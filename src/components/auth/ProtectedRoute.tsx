import React, { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Navigate } from 'react-router-dom';
import { GlobalSkeleton } from '@/components/layout/SkeletonLoader';
import { supabase } from '@/integrations/supabase/client';
import { clearClinicalQueryCache } from '@/lib/queryClient';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { user, loading } = useAuth();

  // Blindagem contra restauração via BFCache (botão Voltar do navegador após logout)
  useEffect(() => {
    const handlePageShow = async (event: PageTransitionEvent) => {
      if (event.persisted) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) {
          clearClinicalQueryCache();
          window.location.replace('/auth');
        }
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  if (loading) {
    return <GlobalSkeleton />;
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
