import React, { createContext, useContext, useState, useEffect } from 'react';
import { adminFetch, setAdminToken, clearAdminToken } from '../lib/api';

export interface AdminUser {
  id: string;
  email: string;
  role: string;
  name: string;
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<{ requires_2fa: boolean; pending_token?: string }>;
  verify2fa: (pending_token: string, code: string) => Promise<AdminUser>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const checkAuth = async () => {
    try {
      const data = await adminFetch<AdminUser>('/auth/me');
      setAdmin(data);
    } catch {
      setAdmin(null);
      clearAdminToken();
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();

    const handleUnauthorized = () => {
      setAdmin(null);
    };
    window.addEventListener('admin:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('admin:unauthorized', handleUnauthorized);
  }, []);

  const login = async (email: string, password: string) => {
    const data = await adminFetch<{ requires_2fa: boolean; pending_token?: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    );
    return data;
  };

  const verify2fa = async (pending_token: string, code: string) => {
    const data = await adminFetch<{ success: boolean; token: string; admin: AdminUser }>(
      '/auth/2fa/verify',
      {
        method: 'POST',
        body: JSON.stringify({ pending_token, code }),
      }
    );
    if (data.token) {
      setAdminToken(data.token);
    }
    setAdmin(data.admin);
    return data.admin;
  };

  const logout = async () => {
    try {
      await adminFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      clearAdminToken();
      setAdmin(null);
    }
  };

  const refreshProfile = async () => {
    await checkAuth();
  };

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        isLoading,
        login,
        verify2fa,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
};

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  }
  return context;
}
