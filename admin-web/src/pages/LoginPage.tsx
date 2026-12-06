import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Film, Lock, Mail } from 'lucide-react';

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('admin@inmyscreen.com');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setError(msg || 'Invalid admin credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B0C0E] p-4">
      <div className="w-full max-w-md bg-[#14161A] border border-white/10 rounded-2xl p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#C81E2B] flex items-center justify-center">
            <Film className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#F7F3EB]">IN MY SCREEN</h1>
            <p className="text-xs text-[#8B909A] uppercase tracking-wider">Centralized Admin Platform</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-[#C81E2B]/15 border border-[#C81E2B]/40 text-sm text-[#F7F3EB]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#8B909A] mb-1.5">Admin Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8B909A] absolute left-3 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg pl-10 pr-3 py-2.5 text-sm text-[#F7F3EB] focus:outline-none focus:border-[#C81E2B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#8B909A] mb-1.5">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8B909A] absolute left-3 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg pl-10 pr-3 py-2.5 text-sm text-[#F7F3EB] focus:outline-none focus:border-[#C81E2B]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#C81E2B] hover:bg-[#E02433] disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg transition"
          >
            {loading ? 'Signing in...' : 'Sign In to Admin Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}
