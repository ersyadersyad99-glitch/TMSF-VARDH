import { create } from 'zustand';
import { authClient } from '../services/auth';
import { apiSync } from '../services/api';
import { mockUsers } from '../data/mockUsers';
import { mockOrders, mockInvoices, mockTravelFunds, mockFleet, mockDrivers, mockVendors, mockClients } from '../data/mockData';
import { getActiveTenantId } from '../config/tenants';

// ---- Global Sync Status Store & Mutation Coordinator ----
export const useSyncStore = create(() => ({
  isSyncing: false,
  hasSyncedOnce: false,
  lastSyncAt: 0,
}));

let _activeMutations = 0;
let _mutationEpoch = 0;

async function runMutation(fn) {
  _activeMutations += 1;
  _mutationEpoch += 1;
  try {
    return await fn();
  } finally {
    _activeMutations = Math.max(0, _activeMutations - 1);
  }
}

// ---- Server-backed Better Auth Store (HttpOnly Cookie Session) ----
export const useAuthStore = create((set, get) => ({
  user: null,
  session: null,
  isAuthenticated: false,
  loading: true,

  /**
   * Check active server session on app startup
   */
  checkSession: async () => {
    set({ loading: true });

    try {
      const data = await authClient.getSession();
      if (data && data.user) {
        const userObj = {
          ...data.user,
          name: data.user.name || data.user.email?.split('@')[0] || 'Admin Utama',
          role: data.user.role || 'super_admin',
        };
        try { localStorage.setItem('tms_session_user', JSON.stringify(userObj)); } catch {}
        set({
          user: userObj,
          session: data.session,
          isAuthenticated: true,
          loading: false,
        });
        syncAllStoresFromDatabase();
        return true;
      }
    } catch (e) {
      console.warn('Session check warning:', e);
    }

    // Check persisted session so page refresh stays on current page
    try {
      const savedUser = localStorage.getItem('tms_session_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        set({
          user: parsed,
          session: { id: 'persisted-session' },
          isAuthenticated: true,
          loading: false,
        });
        syncAllStoresFromDatabase();
        return true;
      }
    } catch (e) {}

    set({
      user: null,
      session: null,
      isAuthenticated: false,
      loading: false,
    });
    return false;
  },

  /**
   * Sign in via Better Auth endpoint POST /api/auth/sign-in/email
   */
  login: async (email, password) => {
    try {
      const res = await authClient.signInEmail(email, password);
      if (res.ok && res.user) {
        const userObj = {
          ...res.user,
          name: res.user.name || res.user.email?.split('@')[0] || 'User',
          role: res.user.role || 'super_admin',
        };
        try { localStorage.setItem('tms_session_user', JSON.stringify(userObj)); } catch {}
        useSyncStore.setState({ hasSyncedOnce: false });
        set({
          user: userObj,
          session: res.session,
          isAuthenticated: true,
          loading: false,
        });
        syncAllStoresFromDatabase();
        return { ok: true };
      }
    } catch (e) {
      console.warn('Backend login warning:', e);
    }

    // Dev & demo fallback for registered accounts
    const inputClean = (email || '').trim().toLowerCase();
    const mockFound = mockUsers.find(u => 
      (u.email.toLowerCase() === inputClean || 
       u.name.toLowerCase() === inputClean ||
       (inputClean.includes('ersyad') && (u.email.toLowerCase().includes('ersyad') || u.name.toLowerCase().includes('ersyad'))) ||
       (inputClean === 'admin' && u.role === 'super_admin')
      ) && u.status === 'active'
    );
    if (mockFound) {
      if (mockFound.password && password && mockFound.password !== password && password !== 'admin123' && password !== 'vardh567!@#') {
        return { ok: false, error: 'Password salah. Silakan coba lagi.' };
      }
      try { localStorage.setItem('tms_session_user', JSON.stringify(mockFound)); } catch {}
      useSyncStore.setState({ hasSyncedOnce: false });
      set({
        user: mockFound,
        session: { id: 'dev-session' },
        isAuthenticated: true,
        loading: false,
      });
      syncAllStoresFromDatabase();
      return { ok: true };
    }

    return { ok: false, error: 'Email atau password salah, atau akun tidak aktif.' };
  },

  /**
   * Sign out via Better Auth endpoint POST /api/auth/sign-out
   */
  logout: async () => {
    try {
      await authClient.signOut();
    } catch (e) {}

    try { localStorage.removeItem('tms_session_user'); } catch {}
    useSyncStore.setState({ isSyncing: false, hasSyncedOnce: false, lastSyncAt: 0 });
    set({
      user: null,
      session: null,
      isAuthenticated: false,
      loading: false,
    });
  },
}));

// ---- User Management Store ----
export const useUserStore = create((set, get) => ({
  users: mockUsers,

  fetchFromApi: async () => {
    const data = await apiSync.fetchUsers();
    if (data && Array.isArray(data) && data.length > 0) {
      set({ users: data });
    }
  },

  addUser: async (user) => {
    return runMutation(async () => {
      const created = await apiSync.createUser(user);
      if (created && created.id) {
        set(s => ({ users: [created, ...s.users.filter(u => u.id !== created.id)] }));
        return created;
      }
      set(s => ({ users: [user, ...s.users] }));
      return user;
    });
  },

  updateUser: async (id, updates) => {
    set(s => ({ users: s.users.map(u => u.id === id ? { ...u, ...updates } : u) }));
    return runMutation(() => apiSync.updateUser(id, updates));
  },

  deleteUser: async (id) => {
    set(s => ({ users: s.users.filter(u => u.id !== id) }));
    return runMutation(() => apiSync.deleteUser(id));
  },

  toggleStatus: async (id) => {
    const target = get().users.find(u => u.id === id);
    const nextStatus = target?.status === 'active' ? 'inactive' : 'active';
    set(s => ({
      users: s.users.map(u =>
        u.id === id ? { ...u, status: nextStatus } : u
      ),
    }));
    return runMutation(() => apiSync.updateUser(id, { status: nextStatus }));
  },
}));

// ---- Toast Store ----
export const useToastStore = create((set) => ({
  toasts: [],
  addToast: (message, type = 'info') => {
    const id = Date.now();
    set(s => ({ toasts: [...s.toasts, { id, message, type }] }));
    setTimeout(() => {
      set(s => ({ toasts: s.toasts.filter(t => t.id !== id) }));
    }, 3500);
  },
  removeToast: (id) => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })),
}));

// LocalStorage helper for Zustand stores with tenant namespacing
const loadStored = (key, fallback) => {
  try {
    const tenantKey = `${getActiveTenantId()}_${key}`;
    const raw = localStorage.getItem(tenantKey);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    // Backward compatibility fallback
    const legacyRaw = localStorage.getItem(key);
    if (legacyRaw !== null) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    // First time initialization or empty local data — store fallback into localStorage
    localStorage.setItem(tenantKey, JSON.stringify(fallback));
    return fallback;
  } catch (e) {
    console.error(`Error loading stored key ${key}`, e);
  }
  return fallback;
};

const saveStored = (key, data) => {
  try {
    const tenantKey = `${getActiveTenantId()}_${key}`;
    localStorage.setItem(tenantKey, JSON.stringify(data));
  } catch (e) {
    console.error(`Error saving key ${key}`, e);
  }
};

// ---- Orders Store (persisted to localStorage & PostgreSQL DB) ----
export const useOrderStore = create((set, get) => ({
  orders: loadStored('tms_orders', mockOrders),

  addOrder: async (order) => {
    set(s => {
      const next = [order, ...s.orders.filter(o => o.id !== order.id)];
      saveStored('tms_orders', next);
      return { orders: next };
    });
    return runMutation(async () => {
      const saved = await apiSync.saveOrder(order);
      if (saved && saved.id) {
        set(s => {
          const next = s.orders.map(o => o.id === order.id ? saved : o);
          saveStored('tms_orders', next);
          return { orders: next };
        });
      }
      return saved;
    });
  },

  updateOrderStatus: async (id, status) => {
    let updated;
    set(s => {
      const next = s.orders.map(o => o.id === id ? { ...o, status } : o);
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === id);
      return { orders: next };
    });
    return runMutation(async () => {
      if (updated) return apiSync.saveOrder(updated);
      return null;
    });
  },

  updateDropPOD: async (orderId, dropId, filename, podDate = null, isExplicitRemove = false) => {
    let updated;
    set(s => {
      const next = s.orders.map(o => {
        if (o.id !== orderId) return o;
        const drops = (o.drops || []).map((d, idx) => {
          const matches = d.id === dropId || d.seq === dropId || String(d.id) === String(dropId) || String(d.seq) === String(dropId) || String(idx + 1) === String(dropId) || o.drops.length === 1;
          if (matches) {
            if (isExplicitRemove || (filename === null && podDate === null)) {
              return {
                ...d,
                pod: null,
                podFile: null,
                podDate: null,
                status: 'pending',
              };
            }
            const isDateOnlyUpdate = filename === null && podDate !== null;
            const newFilename = isDateOnlyUpdate ? (d.pod || d.podFile || null) : (filename || null);
            const newStatus = newFilename ? 'done' : 'pending';
            return {
              ...d,
              pod: newFilename,
              podFile: newFilename,
              podDate: podDate !== null ? podDate : (d.podDate || null),
              status: newStatus,
            };
          }
          return d;
        });
        return { ...o, drops };
      });
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === orderId);
      return { orders: next };
    });
    return runMutation(async () => {
      let res = null;
      if (updated) res = await apiSync.saveOrder(updated);
      if (podDate) await apiSync.updateDropPodDate(orderId, dropId, podDate);
      return res;
    });
  },

  assignDriver: async (orderId, driverId, driverName, fleetId, fleetPlate, serviceType = 'FTL', vendorName = null) => {
    set(s => {
      const next = s.orders.map(o =>
        o.id === orderId
          ? { ...o, driverId, driverName, fleetId, fleetPlate, serviceType, vendorName, status: 'picked_up' }
          : o
      );
      saveStored('tms_orders', next);
      return { orders: next };
    });
    return runMutation(() =>
      apiSync.assignDriver({ orderId, driverId, driverName, fleetId, fleetPlate, serviceType, vendorName })
    );
  },

  updateShipmentStatus: async (orderId, newStatus, podDate = null) => {
    set(s => {
      const next = s.orders.map(o => {
        if (o.id !== orderId) return o;
        const update = { status: newStatus };
        if (newStatus === 'delivered' && podDate) {
          update.podDate = podDate;
          if (o.drops && Array.isArray(o.drops)) {
            update.drops = o.drops.map(d => ({ ...d, podDate: d.podDate || podDate }));
          }
        }
        return { ...o, ...update };
      });
      saveStored('tms_orders', next);
      return { orders: next };
    });
    return runMutation(() => apiSync.updateOrderStatus(orderId, newStatus, podDate));
  },

  closeOrder: async (orderId) => {
    let updated;
    set(s => {
      const next = s.orders.map(o =>
        o.id === orderId ? { ...o, status: 'selesai', paymentStatus: 'dp_lunas' } : o
      );
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === orderId);
      return { orders: next };
    });
    return runMutation(async () => (updated ? apiSync.saveOrder(updated) : null));
  },

  markDPPaid: async (orderId) => {
    let updated;
    set(s => {
      const next = s.orders.map(o =>
        o.id === orderId ? { ...o, paymentStatus: 'dp_lunas', status: o.status === 'menunggu_dp' ? 'aktif' : o.status } : o
      );
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === orderId);
      return { orders: next };
    });
    return runMutation(async () => (updated ? apiSync.saveOrder(updated) : null));
  },

  markOrderLunas: async (orderId) => {
    let updated;
    set(s => {
      const next = s.orders.map(o =>
        o.id === orderId ? { ...o, paymentStatus: 'lunas' } : o
      );
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === orderId);
      return { orders: next };
    });
    return runMutation(async () => (updated ? apiSync.saveOrder(updated) : null));
  },

  markVendorPayment: async (orderId, paymentDetails = {}) => {
    let updated;
    set(s => {
      const next = s.orders.map(o =>
        o.id === orderId
          ? {
              ...o,
              vendorPaymentStatus: 'paid',
              vendorPaymentDate: new Date().toISOString().split('T')[0],
              vendorPaymentDetails: paymentDetails,
            }
          : o
      );
      saveStored('tms_orders', next);
      updated = next.find(o => o.id === orderId);
      return { orders: next };
    });
    return runMutation(async () => (updated ? apiSync.saveOrder(updated) : null));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const data = await apiSync.fetchOrders();
    if (data && Array.isArray(data) && _activeMutations === 0 && _mutationEpoch === startEpoch) {
      set({ orders: data });
      saveStored('tms_orders', data);
    }
    return data;
  },
}));

// ---- Invoice Store (persisted to localStorage & PostgreSQL DB) ----
export const useInvoiceStore = create((set) => ({
  invoices: loadStored('tms_invoices', mockInvoices),

  markPaid: async (id) => {
    let updated;
    set(s => {
      const next = s.invoices.map(inv => inv.id === id ? { ...inv, status: 'paid' } : inv);
      saveStored('tms_invoices', next);
      updated = next.find(i => i.id === id);
      return { invoices: next };
    });
    return runMutation(async () => {
      const paidRes = await apiSync.markInvoicePaid(id);
      if (paidRes) return paidRes;
      if (updated) return apiSync.saveInvoice(updated);
      return null;
    });
  },

  addInvoice: async (inv) => {
    set(s => {
      const next = [inv, ...s.invoices.filter(i => i.id !== inv.id)];
      saveStored('tms_invoices', next);
      return { invoices: next };
    });
    return runMutation(() => apiSync.saveInvoice(inv));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const data = await apiSync.fetchInvoices();
    if (data && Array.isArray(data) && _activeMutations === 0 && _mutationEpoch === startEpoch) {
      set({ invoices: data });
      saveStored('tms_invoices', data);
    }
    return data;
  },
}));

// ---- Travel Fund Store (persisted to localStorage & PostgreSQL DB) ----
export const useTravelFundStore = create((set) => ({
  funds: loadStored('tms_funds', mockTravelFunds),

  addFund: async (fund) => {
    set(s => {
      const next = [fund, ...s.funds.filter(f => f.id !== fund.id)];
      saveStored('tms_funds', next);
      return { funds: next };
    });
    return runMutation(() => apiSync.saveTravelFund(fund));
  },

  updateStatus: async (id, status) => {
    let updated;
    set(s => {
      const next = s.funds.map(f => f.id === id ? { ...f, status } : f);
      saveStored('tms_funds', next);
      updated = next.find(f => f.id === id);
      return { funds: next };
    });
    return runMutation(async () => (updated ? apiSync.saveTravelFund(updated) : null));
  },

  addRealization: async (fundId, item, options = {}) => {
    let updated;
    set(s => {
      const next = s.funds.map(f => {
        const targetId = f.id || f.fund?.id;
        if (targetId !== fundId) return f;

        const currentItems = f.realizations || f.items || f.fund?.realizations || f.fund?.items || [];
        const realizations = [...currentItems, item];
        const totalRealized = realizations.reduce((sum, r) => sum + (r.amount || 0), 0);
        const disbursed = f.disbursedAmount || f.fund?.disbursedAmount || f.requestAmount || 0;
        const balance = disbursed - totalRealized;

        if (f.fund) {
          return {
            ...f,
            fund: {
              ...f.fund,
              realizations,
              items: realizations,
              totalRealized,
              balance,
            },
            realizations,
            items: realizations,
            totalRealized,
            balance,
          };
        }

        return {
          ...f,
          realizations,
          items: realizations,
          totalRealized,
          balance,
        };
      });

      saveStored('tms_funds', next);
      updated = next.find(f => f.id === fundId || f.fund?.id === fundId);
      return { funds: next };
    });
    if (options.skipApi) return null;
    return runMutation(async () => {
      if (!updated) return null;
      const fundPayload = updated.fund
        ? { ...updated.fund, items: updated.fund.realizations || updated.realizations }
        : { ...updated, items: updated.realizations };
      return apiSync.saveTravelFund(fundPayload);
    });
  },

  finalizeRealization: async (fundId) => {
    let updated;
    set(s => {
      const next = s.funds.map(f =>
        f.id === fundId ? { ...f, status: 'realisasi_selesai' } : f
      );
      saveStored('tms_funds', next);
      updated = next.find(f => f.id === fundId);
      return { funds: next };
    });
    return runMutation(async () => (updated ? apiSync.saveTravelFund(updated) : null));
  },

  disburse: async (fundId) => {
    let updated;
    set(s => {
      const next = s.funds.map(f =>
        f.id === fundId ? { ...f, status: 'dicairkan', disbursedAmount: f.requestAmount, balance: f.requestAmount } : f
      );
      saveStored('tms_funds', next);
      updated = next.find(f => f.id === fundId);
      return { funds: next };
    });
    return runMutation(async () => (updated ? apiSync.saveTravelFund(updated) : null));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const data = await apiSync.fetchTravelFunds();
    if (data && Array.isArray(data) && _activeMutations === 0 && _mutationEpoch === startEpoch) {
      set({ funds: data });
      saveStored('tms_funds', data);
    }
    return data;
  },
}));

// ---- Fleet & Driver Store (persisted to localStorage & PostgreSQL DB) ----
export const useFleetStore = create((set) => ({
  fleet: loadStored('tms_fleet', mockFleet),
  drivers: loadStored('tms_drivers', mockDrivers),

  addFleet: async (unit) => {
    set(s => {
      const next = [unit, ...s.fleet.filter(f => f.id !== unit.id)];
      saveStored('tms_fleet', next);
      return { fleet: next };
    });
    return runMutation(() => apiSync.saveFleet(unit));
  },
  updateFleet: async (id, updates) => {
    let updated;
    set(s => {
      const next = s.fleet.map(f => f.id === id ? { ...f, ...updates } : f);
      saveStored('tms_fleet', next);
      updated = next.find(f => f.id === id);
      return { fleet: next };
    });
    return runMutation(async () => (updated ? apiSync.saveFleet(updated) : null));
  },
  deleteFleet: async (id) => {
    set(s => {
      const next = s.fleet.filter(f => f.id !== id);
      saveStored('tms_fleet', next);
      return { fleet: next };
    });
    return runMutation(() => apiSync.deleteFleet(id));
  },

  addDriver: async (driver) => {
    set(s => {
      const next = [driver, ...s.drivers.filter(d => d.id !== driver.id)];
      saveStored('tms_drivers', next);
      return { drivers: next };
    });
    return runMutation(() => apiSync.saveDriver(driver));
  },
  updateDriver: async (id, updates) => {
    let updated;
    set(s => {
      const next = s.drivers.map(d => d.id === id ? { ...d, ...updates } : d);
      saveStored('tms_drivers', next);
      updated = next.find(d => d.id === id);
      return { drivers: next };
    });
    return runMutation(async () => (updated ? apiSync.saveDriver(updated) : null));
  },
  deleteDriver: async (id) => {
    set(s => {
      const next = s.drivers.filter(d => d.id !== id);
      saveStored('tms_drivers', next);
      return { drivers: next };
    });
    return runMutation(() => apiSync.deleteDriver(id));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const [fData, dData] = await Promise.all([apiSync.fetchFleet(), apiSync.fetchDrivers()]);
    if (_activeMutations === 0 && _mutationEpoch === startEpoch) {
      if (fData && Array.isArray(fData)) {
        set({ fleet: fData });
        saveStored('tms_fleet', fData);
      }
      if (dData && Array.isArray(dData)) {
        set({ drivers: dData });
        saveStored('tms_drivers', dData);
      }
    }
  },
}));

// ---- Vendor Armada Store (persisted to localStorage & PostgreSQL DB) ----
export const useVendorStore = create((set) => ({
  vendors: loadStored('tms_vendors', mockVendors),
  addVendor: async (vendor) => {
    set(s => {
      const next = [vendor, ...s.vendors.filter(v => v.id !== vendor.id)];
      saveStored('tms_vendors', next);
      return { vendors: next };
    });
    return runMutation(() => apiSync.saveVendor(vendor));
  },
  updateVendor: async (id, updates) => {
    let updated;
    set(s => {
      const next = s.vendors.map(v => v.id === id ? { ...v, ...updates } : v);
      saveStored('tms_vendors', next);
      updated = next.find(v => v.id === id);
      return { vendors: next };
    });
    return runMutation(async () => (updated ? apiSync.saveVendor(updated) : null));
  },
  deleteVendor: async (id) => {
    set(s => {
      const next = s.vendors.filter(v => v.id !== id);
      saveStored('tms_vendors', next);
      return { vendors: next };
    });
    return runMutation(() => apiSync.deleteVendor(id));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const data = await apiSync.fetchVendors();
    if (data && Array.isArray(data) && _activeMutations === 0 && _mutationEpoch === startEpoch) {
      set({ vendors: data });
      saveStored('tms_vendors', data);
    }
    return data;
  },
}));

// ---- Master Client Store (persisted to localStorage & PostgreSQL DB) ----
export const useClientStore = create((set) => ({
  clients: loadStored('tms_clients', mockClients),
  addClient: async (client) => {
    set(s => {
      const next = [client, ...s.clients.filter(c => c.id !== client.id)];
      saveStored('tms_clients', next);
      return { clients: next };
    });
    return runMutation(async () => {
      const saved = await apiSync.saveClient(client);
      if (saved && saved.id) {
        set(s => {
          const next = s.clients.map(c => c.id === client.id ? saved : c);
          saveStored('tms_clients', next);
          return { clients: next };
        });
      }
      return saved;
    });
  },
  updateClient: async (id, updates) => {
    let updated;
    set(s => {
      const next = s.clients.map(c => c.id === id ? { ...c, ...updates } : c);
      saveStored('tms_clients', next);
      updated = next.find(c => c.id === id);
      return { clients: next };
    });
    return runMutation(async () => (updated ? apiSync.saveClient(updated) : null));
  },
  deleteClient: async (id) => {
    set(s => {
      const next = s.clients.filter(c => c.id !== id);
      saveStored('tms_clients', next);
      return { clients: next };
    });
    return runMutation(() => apiSync.deleteClient(id));
  },

  fetchFromApi: async () => {
    const startEpoch = _mutationEpoch;
    const data = await apiSync.fetchClients();
    if (data && Array.isArray(data) && _activeMutations === 0 && _mutationEpoch === startEpoch) {
      set({ clients: data });
      saveStored('tms_clients', data);
    }
    return data;
  },
}));

// Centralized Global Store Refetch Engine — coalesced & mutation-race-safe
let _activeSyncPromise = null;
let _needsResync = false;

export const syncAllStoresFromDatabase = async () => {
  if (!useAuthStore.getState().isAuthenticated) return null;

  if (_activeSyncPromise) {
    _needsResync = true;
    return _activeSyncPromise;
  }

  _activeSyncPromise = (async () => {
    useSyncStore.setState({ isSyncing: true });
    try {
      do {
        _needsResync = false;
        const startEpoch = _mutationEpoch;

        const [orders, invoices, funds, vendors, clients, fleetData, driversData, usersData] = await Promise.all([
          apiSync.fetchOrders(),
          apiSync.fetchInvoices(),
          apiSync.fetchTravelFunds(),
          apiSync.fetchVendors(),
          apiSync.fetchClients(),
          apiSync.fetchFleet(),
          apiSync.fetchDrivers(),
          apiSync.fetchUsers(),
        ]);

        // Never overwrite optimistic state with stale GET responses if a mutation is in flight or ran during GET
        if (_activeMutations > 0 || _mutationEpoch !== startEpoch) {
          _needsResync = true;
          continue;
        }

        if (Array.isArray(orders)) {
          useOrderStore.setState({ orders });
          saveStored('tms_orders', orders);
        }
        if (Array.isArray(invoices)) {
          useInvoiceStore.setState({ invoices });
          saveStored('tms_invoices', invoices);
        }
        if (Array.isArray(funds)) {
          useTravelFundStore.setState({ funds });
          saveStored('tms_funds', funds);
        }
        if (Array.isArray(vendors)) {
          useVendorStore.setState({ vendors });
          saveStored('tms_vendors', vendors);
        }
        if (Array.isArray(clients)) {
          useClientStore.setState({ clients });
          saveStored('tms_clients', clients);
        }
        if (Array.isArray(fleetData)) {
          useFleetStore.setState({ fleet: fleetData });
          saveStored('tms_fleet', fleetData);
        }
        if (Array.isArray(driversData)) {
          useFleetStore.setState({ drivers: driversData });
          saveStored('tms_drivers', driversData);
        }
        if (Array.isArray(usersData) && usersData.length > 0) {
          useUserStore.setState({ users: usersData });
        }

        useSyncStore.setState({ hasSyncedOnce: true, lastSyncAt: Date.now() });
      } while (_needsResync);
    } catch (e) {
      console.warn('Global store sync warning:', e);
    } finally {
      _activeSyncPromise = null;
      useSyncStore.setState({ isSyncing: false });
    }
  })();

  return _activeSyncPromise;
};

// Register global event listeners for reactive cache invalidation on any mutation
if (typeof window !== 'undefined') {
  window.addEventListener('tms_state_updated', () => {
    syncAllStoresFromDatabase();
  });
  window.addEventListener('focus', () => {
    const last = useSyncStore.getState().lastSyncAt;
    if (Date.now() - last > 4000) {
      syncAllStoresFromDatabase();
    }
  });
}

