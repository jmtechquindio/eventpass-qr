import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { OrgRole, Organization, Profile } from '@/types/domain';

interface MembershipWithOrg {
  organization_id: string;
  role: OrgRole;
  organizations: Organization;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: MembershipWithOrg[];
  activeOrg: Organization | null;
  activeRole: OrgRole | null;
  setActiveOrgId: (orgId: string) => void;
  loading: boolean;
  refreshMemberships: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ACTIVE_ORG_KEY = 'eventpass_active_org_id';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memberships, setMemberships] = useState<MembershipWithOrg[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_ORG_KEY)
  );
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const loadUserData = useCallback(async (userId: string) => {
    if (!supabase) return;
    const [profileRes, membersRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase
        .from('organization_members')
        .select('organization_id, role, organizations(*)')
        .eq('user_id', userId),
    ]);

    if (profileRes.data) {
      setProfile(profileRes.data as Profile);
    }

    if (membersRes.data) {
      const valid = (membersRes.data as unknown as MembershipWithOrg[]).filter(
        (m) => m.organizations !== null
      );
      setMemberships(valid);
      if (valid.length > 0) {
        const stored = localStorage.getItem(ACTIVE_ORG_KEY);
        const match = valid.find((m) => m.organization_id === stored);
        const chosen = match ? match.organization_id : valid[0].organization_id;
        setActiveOrgIdState(chosen);
        localStorage.setItem(ACTIVE_ORG_KEY, chosen);
      } else {
        setActiveOrgIdState(null);
      }
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadUserData(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        loadUserData(nextSession.user.id);
      } else {
        setProfile(null);
        setMemberships([]);
        setActiveOrgIdState(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadUserData]);

  const setActiveOrgId = (orgId: string) => {
    setActiveOrgIdState(orgId);
    localStorage.setItem(ACTIVE_ORG_KEY, orgId);
  };

  const refreshMemberships = async () => {
    if (session?.user) {
      await loadUserData(session.user.id);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    localStorage.removeItem(ACTIVE_ORG_KEY);
  };

  const activeMembership = memberships.find((m) => m.organization_id === activeOrgId) || memberships[0];

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        memberships,
        activeOrg: activeMembership?.organizations ?? null,
        activeRole: activeMembership?.role ?? null,
        setActiveOrgId,
        loading,
        refreshMemberships,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
