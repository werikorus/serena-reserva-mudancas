import Dashboard from './dashboard';

export const dynamic = 'force-dynamic';

export default function Home() {
  return <Dashboard url={process.env.SUPABASE_URL} publicKey={process.env.SUPABASE_PUBLIC_KEY} />;
}
