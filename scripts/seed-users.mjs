// Creates (or resets) the 2 test customers and 2 test drivers.
//   node --env-file=.env scripts/seed-users.mjs
// Needs EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and TEST_USER_PASSWORD.
// Phones must match the test numbers in Auth > Phone (see supabase/config.jsonc).
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.TEST_USER_PASSWORD;
const domain = process.env.TEST_EMAIL_DOMAIN || 'instasupply.test';

if (!url || !serviceKey || !password) {
  console.error('Set EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and TEST_USER_PASSWORD.');
  process.exit(1);
}
if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
  console.error('TEST_USER_PASSWORD needs 10+ characters with letters and digits.');
  process.exit(1);
}

const USERS = [
  { email: `customer1@${domain}`, name: 'Casey Customer', phone: '14165550101', otp: '101101', role: 'customer' },
  { email: `customer2@${domain}`, name: 'Chris Customer', phone: '14165550102', otp: '102102', role: 'customer' },
  { email: `driver1@${domain}`, name: 'Dana Driver', phone: '14165550201', otp: '201201', role: 'driver' },
  { email: `driver2@${domain}`, name: 'Devon Driver', phone: '14165550202', otp: '202202', role: 'driver' },
];

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: list, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
if (listError) throw listError;

for (const u of USERS) {
  const attrs = {
    email: u.email,
    password,
    phone: u.phone,
    email_confirm: true,
    phone_confirm: true,
    user_metadata: { full_name: u.name },
  };
  const existing = list.users.find((x) => x.email === u.email);
  const { data, error } = existing
    ? await admin.auth.admin.updateUserById(existing.id, attrs)
    : await admin.auth.admin.createUser(attrs);
  if (error) throw new Error(`${u.email}: ${error.message}`);

  // Roles are only ever set here, with the service role. Sign-up always makes customers.
  const { error: profileError } = await admin
    .from('profiles')
    .update({ role: u.role, full_name: u.name, ...(u.role === 'driver' ? { is_available: true } : {}) })
    .eq('id', data.user.id);
  if (profileError) throw new Error(`${u.email} profile: ${profileError.message}`);

  console.log(`${existing ? 'updated' : 'created'}  ${u.role.padEnd(8)} ${u.email.padEnd(32)} +${u.phone}  code ${u.otp}`);
}
console.log('\nPassword for all four: the TEST_USER_PASSWORD from your .env');
