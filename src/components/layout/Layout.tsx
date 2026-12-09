import React, { useState } from 'react';
import Header from './Header';
import Sidebar from './Sidebar';
import { useBackupAutomatico } from '@/hooks/useBackupAutomatico';
import { CommandPalette } from './CommandPalette';
import { useLocation, Link } from 'react-router-dom';
import { Home, Users, Calendar, CalendarCheck2, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  useBackupAutomatico();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const toggleSidebar = () => setSidebarOpen((prev) => !prev);
  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="min-h-screen bg-muted flex w-full overflow-x-hidden">
      <CommandPalette />
      <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} />

      <div className="flex-1 flex flex-col min-w-0 w-full lg:pl-60 overflow-x-hidden">
        <Header onMenuToggle={toggleSidebar} />
        <main className="flex-1 overflow-x-hidden w-full px-3.5 sm:px-6 py-4 sm:py-6 pb-28 lg:pb-12 pb-mobile-nav safe-left safe-right">
          <div
            key={location.pathname}
            className="w-full max-w-7xl mx-auto h-full min-w-0 animate-in fade-in duration-200"
          >
            {children}
          </div>
        </main>
      </div>

      {/* Barra de Navegação Inferior no Mobile (alvos >= 48px, safe-bottom iOS) */}
      <nav
        aria-label="Navegação principal mobile"
        className="fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-border flex items-stretch justify-around px-1 lg:hidden shadow-lg nav-mobile-height safe-bottom"
      >
        <Link
          to="/"
          className={cn(
            "flex flex-col items-center justify-center flex-1 min-h-[48px] py-1.5 text-[11px] font-medium transition-colors",
            location.pathname === '/' || location.pathname === '/dashboard'
              ? "text-primary font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Home className="h-5 w-5 mb-0.5 shrink-0" />
          <span>Início</span>
        </Link>

        <Link
          to="/pacientes"
          className={cn(
            "flex flex-col items-center justify-center flex-1 min-h-[48px] py-1.5 text-[11px] font-medium transition-colors",
            location.pathname.startsWith('/pacientes')
              ? "text-primary font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Users className="h-5 w-5 mb-0.5 shrink-0" />
          <span>Pacientes</span>
        </Link>

        <Link
          to="/agenda"
          className={cn(
            "flex flex-col items-center justify-center flex-1 min-h-[48px] py-1.5 text-[11px] font-medium transition-colors",
            location.pathname.startsWith('/agenda')
              ? "text-primary font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Calendar className="h-5 w-5 mb-0.5 shrink-0" />
          <span>Agenda</span>
        </Link>

        <Link
          to="/tarefas"
          className={cn(
            "flex flex-col items-center justify-center flex-1 min-h-[48px] py-1.5 text-[11px] font-medium transition-colors",
            location.pathname.startsWith('/tarefas')
              ? "text-primary font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <CalendarCheck2 className="h-5 w-5 mb-0.5 shrink-0" />
          <span>Tarefas</span>
        </Link>

        <button
          type="button"
          onClick={toggleSidebar}
          className={cn(
            "flex flex-col items-center justify-center flex-1 min-h-[48px] py-1.5 text-[11px] font-medium transition-colors",
            sidebarOpen ? "text-primary font-semibold" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Menu className="h-5 w-5 mb-0.5 shrink-0" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
};

export default Layout;
