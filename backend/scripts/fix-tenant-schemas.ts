import { neon } from '@neondatabase/serverless';

const NEON_BASE = 'postgresql://neondb_owner:npg_F0aKd2qPlMjv@ep-lively-credit-b39j75ag.c-4.ap-southeast-1.aws.neon.tech';

const FULL_TENANT_TABLES = [
  `CREATE TABLE IF NOT EXISTS clients (
    id varchar(50) PRIMARY KEY,
    name varchar(255) NOT NULL,
    contact varchar(100),
    address text,
    bank_account varchar(255),
    pic varchar(150),
    phone varchar(50),
    email varchar(150),
    city varchar(100),
    status varchar(30) DEFAULT 'active',
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS drivers (
    id varchar(50) PRIMARY KEY,
    name varchar(255) NOT NULL,
    phone varchar(50),
    license varchar(100),
    status varchar(30) NOT NULL DEFAULT 'available',
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS fleet (
    id varchar(50) PRIMARY KEY,
    plate varchar(50) NOT NULL,
    type varchar(100),
    capacity varchar(50),
    vendor varchar(255),
    status varchar(30) NOT NULL DEFAULT 'available',
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS vendors (
    id varchar(50) PRIMARY KEY,
    name varchar(255) NOT NULL,
    contact varchar(100),
    address text,
    bank_account varchar(255),
    pic varchar(150),
    phone varchar(50),
    email varchar(150),
    city varchar(100),
    status varchar(30) DEFAULT 'active',
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS locations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    province varchar(100) NOT NULL,
    city varchar(100) NOT NULL,
    store varchar(200),
    created_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id varchar(30) PRIMARY KEY,
    so_number varchar(50),
    client_name varchar(255),
    client_id varchar(50) REFERENCES clients(id),
    date date NOT NULL,
    pickup_date date,
    etd_date date,
    eta_date date,
    pod_date date,
    total_value integer NOT NULL,
    dp_amount integer NOT NULL DEFAULT 0,
    final_amount integer NOT NULL DEFAULT 0,
    buying_price integer DEFAULT 0,
    status varchar(30) NOT NULL DEFAULT 'menunggu_dp',
    payment_status varchar(30) NOT NULL DEFAULT 'belum_dp',
    payment_type varchar(50) DEFAULT '70:30',
    invoice_pending boolean DEFAULT false,
    top_days integer,
    service_type varchar(50) DEFAULT 'FTL',
    unit_type varchar(50),
    kubikasi varchar(50),
    tonase varchar(50),
    weight varchar(50),
    origin_province varchar(100),
    origin_city varchar(100),
    origin_district varchar(100),
    origin_store varchar(200),
    driver_id varchar(50) REFERENCES drivers(id),
    driver_name varchar(150),
    fleet_id varchar(50) REFERENCES fleet(id),
    fleet_plate varchar(50),
    vendor_name varchar(150),
    vendor_payment_status varchar(30) DEFAULT 'unpaid',
    vendor_payment_date date,
    vendor_payment_details text,
    cost_breakdown text,
    notes text,
    created_by text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS order_drops (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id varchar(30) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    seq integer NOT NULL,
    province varchar(100),
    city varchar(100),
    district varchar(100),
    store varchar(200),
    pic varchar(150),
    phone varchar(50),
    status varchar(20) NOT NULL DEFAULT 'pending',
    pod_file varchar(500),
    pod_date date,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id varchar(50) PRIMARY KEY,
    order_id varchar(30) NOT NULL REFERENCES orders(id),
    client_id varchar(50) REFERENCES clients(id),
    client_name varchar(255),
    payment_type varchar(50),
    top_days integer,
    type varchar(20) NOT NULL,
    amount integer NOT NULL,
    issue_date date NOT NULL,
    due_date date NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'unpaid',
    paid_at timestamp,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS travel_funds (
    id varchar(30) PRIMARY KEY,
    order_id varchar(30) NOT NULL REFERENCES orders(id),
    driver_id varchar(50) REFERENCES drivers(id),
    request_amount integer NOT NULL,
    disbursed_amount integer NOT NULL DEFAULT 0,
    total_realized integer NOT NULL DEFAULT 0,
    balance integer NOT NULL DEFAULT 0,
    status varchar(30) NOT NULL DEFAULT 'pengajuan',
    request_date date NOT NULL,
    disbursed_at timestamp,
    finalized_at timestamp,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS travel_fund_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    travel_fund_id varchar(30) NOT NULL REFERENCES travel_funds(id) ON DELETE CASCADE,
    category varchar(50) NOT NULL DEFAULT 'Uang Jalan Driver',
    description varchar(255) NOT NULL,
    amount integer NOT NULL,
    has_receipt boolean NOT NULL DEFAULT false,
    receipt_file varchar(500),
    created_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS uploaded_files (
    id varchar(255) PRIMARY KEY,
    filename varchar(255) NOT NULL UNIQUE,
    mime_type varchar(100) NOT NULL,
    data text NOT NULL,
    created_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS gps_providers (
    id varchar(50) PRIMARY KEY,
    name varchar(100) NOT NULL,
    base_url varchar(255),
    api_token text,
    provider_type varchar(50) NOT NULL DEFAULT 'generic_rest',
    active boolean NOT NULL DEFAULT true,
    polling_interval_sec integer DEFAULT 30,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS gps_devices (
    id varchar(50) PRIMARY KEY,
    vehicle_id varchar(50) NOT NULL REFERENCES fleet(id) ON DELETE CASCADE,
    provider_id varchar(50) REFERENCES gps_providers(id) ON DELETE SET NULL,
    device_uid varchar(100) NOT NULL UNIQUE,
    status varchar(30) NOT NULL DEFAULT 'OFFLINE',
    last_latitude double precision,
    last_longitude double precision,
    last_speed real DEFAULT 0,
    last_heading real DEFAULT 0,
    last_ignition boolean DEFAULT false,
    last_timestamp timestamp,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS gps_location_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id varchar(50) NOT NULL REFERENCES fleet(id) ON DELETE CASCADE,
    device_id varchar(50) REFERENCES gps_devices(id) ON DELETE SET NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    speed real DEFAULT 0,
    heading real DEFAULT 0,
    ignition boolean DEFAULT false,
    recorded_at timestamp NOT NULL,
    created_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS vendor_tracking_links (
    id varchar(50) PRIMARY KEY,
    vendor_id varchar(50) REFERENCES vendors(id) ON DELETE SET NULL,
    vendor_name varchar(150) NOT NULL,
    do_reference varchar(50),
    vehicle_plate varchar(50) NOT NULL,
    fleet_id varchar(50) REFERENCES fleet(id) ON DELETE SET NULL,
    driver_name varchar(150),
    tracking_url text NOT NULL,
    expires_at timestamp,
    status varchar(30) NOT NULL DEFAULT 'ACTIVE',
    notes text,
    created_by text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_gps_history_veh_time ON gps_location_history (vehicle_id, recorded_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_gps_devices_veh ON gps_devices (vehicle_id)`,
  `CREATE INDEX IF NOT EXISTS idx_vtl_do_ref ON vendor_tracking_links (do_reference)`,
  `CREATE INDEX IF NOT EXISTS idx_vtl_plate ON vendor_tracking_links (vehicle_plate)`,
  `CREATE INDEX IF NOT EXISTS idx_vtl_status ON vendor_tracking_links (status)`,
];

async function main() {
  const adminSql = neon(`${NEON_BASE}/tms_db?sslmode=require`);

  // 1. Ensure tmsf_demo exists
  const existingDemo = await adminSql.query("SELECT datname FROM pg_database WHERE datname = 'tmsf_demo'");
  if (existingDemo.length === 0) {
    console.log('Creating database tmsf_demo...');
    await adminSql.query('CREATE DATABASE tmsf_demo');
    console.log('Database tmsf_demo created!');
  } else {
    console.log('Database tmsf_demo already exists.');
  }

  // 2. Provision full schema into tmsf_demo
  const demoSql = neon(`${NEON_BASE}/tmsf_demo?sslmode=require`);
  for (const stmt of FULL_TENANT_TABLES) {
    await demoSql.query(stmt);
  }
  console.log('Schema provisioned in tmsf_demo.');

  // Seed baseline demo master data in tmsf_demo only if empty
  const demoClients = await demoSql.query('SELECT COUNT(*) FROM clients');
  if (Number(demoClients[0].count) === 0) {
    await demoSql.query(`
      INSERT INTO clients (id, name, contact, address, bank_account, city, status) VALUES
      ('c1', 'PT Indofood Sukses Makmur Tbk', '021-57958822 (Pak Budi)', 'Indofood Tower, Jakarta', 'BCA 088-291-0021', 'Jakarta', 'active'),
      ('c2', 'PT Unilever Indonesia Tbk', '021-80827000 (Ibu Rina)', 'BSD Green Office Park, Tangerang', 'Mandiri 122-00-091288', 'Tangerang', 'active'),
      ('c3', 'PT Mayora Indah Tbk', '021-80637700 (Pak Hendra)', 'Tomang Raya, Jakarta Barat', 'BCA 542-001-9910', 'Jakarta', 'active')
      ON CONFLICT (id) DO NOTHING
    `);
    await demoSql.query(`
      INSERT INTO vendors (id, name, contact, address, bank_account, pic, phone, city, status) VALUES
      ('v1', 'PT Sinar Trans Logistics', '0812-3456-7890', 'Cakung, Jakarta Timur', 'BCA 091-221-8891', 'Pak Agus', '0812-3456-7890', 'Jakarta', 'active'),
      ('v2', 'CV Karya Armada Mandiri', '0813-9988-7766', 'Margomulyo, Surabaya', 'Mandiri 141-00-882910', 'Pak Dedi', '0813-9988-7766', 'Surabaya', 'active')
      ON CONFLICT (id) DO NOTHING
    `);
    await demoSql.query(`
      INSERT INTO fleet (id, plate, type, capacity, vendor, status) VALUES
      ('f1', 'B 9241 VDH', 'CDD Long Box', '5 Ton', 'PT Sinar Trans Logistics', 'available'),
      ('f2', 'B 9812 VDH', 'Fuso Tronton', '15 Ton', 'PT Sinar Trans Logistics', 'available'),
      ('f3', 'L 9033 VDH', 'Tronton Wingbox', '25 Ton', 'CV Karya Armada Mandiri', 'available')
      ON CONFLICT (id) DO NOTHING
    `);
    await demoSql.query(`
      INSERT INTO drivers (id, name, phone, license, status) VALUES
      ('d1', 'Ahmad Fauzi', '0812-1122-3344', 'B2 Umum', 'available'),
      ('d2', 'Supriadi', '0812-5566-7788', 'B2 Umum', 'available')
      ON CONFLICT (id) DO NOTHING
    `);
    console.log('Seeded baseline demo master data in tmsf_demo.');
  }

  // 3. Fix tmsf_vardh missing/mismatched GPS & upload tables cleanly
  const vardhSql = neon(`${NEON_BASE}/tmsf_vardh?sslmode=require`);
  const gpsDevCols = await vardhSql.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'gps_devices'"
  );
  const colNames = gpsDevCols.map((c: any) => c.column_name);
  if (!colNames.includes('vehicle_id')) {
    const devCountRes = await vardhSql.query('SELECT COUNT(*) FROM gps_devices');
    if (Number(devCountRes[0].count) === 0) {
      console.log('Replacing empty legacy gps_devices table in tmsf_vardh...');
      await vardhSql.query('DROP TABLE IF EXISTS gps_telemetry CASCADE');
      await vardhSql.query('DROP TABLE IF EXISTS gps_devices CASCADE');
    }
  }

  for (const stmt of FULL_TENANT_TABLES) {
    await vardhSql.query(stmt);
  }
  console.log('Verified full schema in tmsf_vardh.');
}

main()
  .then(() => {
    console.log('ALL TENANT SCHEMAS FIXED SUCCESSFULLY.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Schema fix failed:', err);
    process.exit(1);
  });
