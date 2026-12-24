import { ReactNode, useCallback, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Home, Users, Filter as FunnelIcon, Settings as SettingsIcon,
  UsersRound, PanelLeftClose, PanelLeft, Menu, X, Gauge, FileCheck2, FolderKanban, Moon, Sun, LogOut, Search, Workflow, Network, Library, SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ATALHO, Busca } from "./Busca";
import wsaLogo from "@/assets/wsa-logo.png";
import wsaLogoDark from "@/assets/wsa-logo-dark.png";

interface ItemNav {
  label: string;
  icon: typeof Home;
  path: string;
  restrito?: "admin" | "gestao";
}

const NAVEGACAO: ItemNav[] = [
  { label: "Início", icon: Home, path: "/" },
  { label: "Carteira de projetos", icon: FolderKanban, path: "/carteira" },
  { label: "Clientes recorrentes", icon: Users, path: "/recorrentes" },
  { label: "Funil de prospecção", icon: FunnelIcon, path: "/prospeccao" },
  { label: "Registros na junta", icon: FileCheck2, path: "/registros" },
  { label: "Indicadores por área", icon: Gauge, path: "/indicadores" },
  { label: "Processos", icon: Workflow, path: "/processos" },
];
// Aparecem abaixo de Processos quando o módulo está aberto
const PROCESSOS: ItemNav[] = [
  { label: "Cadeia de valor", icon: Network, path: "/processos/cadeia" },
  { label: "Biblioteca", icon: Library, path: "/processos/biblioteca" },
  { label: "Estrutura", icon: SlidersHorizontal, path: "/processos/estrutura", restrito: "gestao" },
];

const ADMINISTRACAO: ItemNav[] = [
  { label: "Usuários", icon: UsersRound, path: "/users", restrito: "admin" },
  { label: "Configurações", icon: SettingsIcon, path: "/settings", restrito: "admin" },
];

// O menu é montado de novo a cada tela: sem guardar a escolha, ele reabria ao navegar
const CHAVE_MENU = "wsa_menu_recolhido";
const lerMenu = () => { try { return localStorage.getItem(CHAVE_MENU) === "1"; } catch { return false; } };

/** Sem nome no cadastro, "carolina.l@…" aparece como "Carolina L." */
const nomeDoEmail = (email: string) => email.split("@")[0].split(/[._-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1) + (p.length === 1 ? "." : "")).join(" ");

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isAdmin, hasRole, user, signOut, somenteIndicadores } = useAuth();
  const { isDark, toggle: alternarTema } = useTheme();
  const [recolhida, setRecolhida] = useState(lerMenu);
  const [menuMobile, setMenuMobile] = useState(false);
  const [busca, setBusca] = useState(false);
  const abrirBusca = useCallback(() => setBusca(true), []);
  const alternarMenu = () => setRecolhida((v) => {
    try { localStorage.setItem(CHAVE_MENU, v ? "0" : "1"); } catch { /* sem armazenamento, vale só nesta tela */ }
    return !v;
  });

  // Perfil "indicadores" só enxerga a própria tela.
  const inicio = somenteIndicadores ? "/indicadores" : "/";
  const base = somenteIndicadores ? NAVEGACAO.filter((i) => i.path === "/indicadores" || i.path === "/processos") : NAVEGACAO;
  const subitens = PROCESSOS.filter((i) => !i.restrito || isAdmin || hasRole("gestao"));
  const navegacao = pathname.startsWith("/processos") ? base.flatMap((i) => (i.path === "/processos" ? [i, ...subitens] : [i])) : base;
  const ehSub = (item: ItemNav) => PROCESSOS.includes(item);

  const podeVer = (item: ItemNav) => {
    if (somenteIndicadores) return false;
    return !item.restrito || isAdmin;
  };

  const administracao = ADMINISTRACAO.filter(podeVer);
  const ativo = (path: string) => (path === "/" ? pathname === "/"
    : path === "/processos" ? pathname.startsWith(path) && !subitens.some((i) => pathname.startsWith(i.path)) : pathname.startsWith(path));

  const email = user?.email ?? "";
  const nome = String(user?.user_metadata?.name || nomeDoEmail(email) || "Conta");
  const iniciais = (nome.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("") || "?").toUpperCase();

  const Conta = ({ recolhida }: { recolhida: boolean }) => (
    <DropdownMenu>
      <DropdownMenuTrigger title={recolhida ? nome : undefined} aria-label={`Conta de ${nome}`}
        className={cn("w-full flex items-center gap-2.5 h-10 rounded-lg text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          recolhida ? "justify-center" : "px-2")}>
        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center shrink-0">{iniciais}</span>
        {!recolhida && <span className="text-[13px] truncate">{nome}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        {email && <p className="px-2 py-1.5 text-xs text-muted-foreground truncate">{email}</p>}
        <DropdownMenuItem onClick={alternarTema} className="cursor-pointer">
          {isDark ? <Sun className="w-4 h-4 mr-2" /> : <Moon className="w-4 h-4 mr-2" />}{isDark ? "Modo claro" : "Modo escuro"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={async () => { await signOut(); navigate("/auth"); }} className="cursor-pointer">
          <LogOut className="w-4 h-4 mr-2" />Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const Navegacao = ({ aoNavegar, recolhida }: { aoNavegar?: () => void; recolhida: boolean }) => (
    <nav className="flex-1 overflow-y-auto py-3">
      <ul className="space-y-px">
        <li className="pb-2">
          <button type="button" onClick={() => { aoNavegar?.(); abrirBusca(); }} title={recolhida ? `Buscar (${ATALHO})` : undefined} aria-label="Buscar no painel"
            className={cn("w-full flex items-center gap-2.5 h-9 text-[13px] text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent/35 transition-colors", recolhida ? "justify-center" : "px-3")}>
            <Search className="w-[17px] h-[17px] shrink-0 opacity-75" />
            {!recolhida && <><span className="flex-1 text-left">Buscar</span><span aria-hidden className="text-[11px] opacity-75">{ATALHO}</span></>}
          </button>
        </li>
        {navegacao.map((item) => (
          <li key={item.path} className={cn(ehSub(item) && !recolhida && "pl-4")}>
            <BotaoNav item={item} ativo={ativo(item.path)} recolhida={recolhida}
              onClick={() => { navigate(item.path); aoNavegar?.(); }} />
          </li>
        ))}
      </ul>

      {administracao.length > 0 && (
        <>
          <div className={cn("mt-5 mb-1.5 px-3", recolhida && "px-2")}>
            {recolhida
              ? <div className="h-px bg-sidebar-border" />
              : <p className="text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/85">Administração</p>}
          </div>
          <ul className="space-y-px">
            {administracao.map((item) => (
              <li key={item.path}>
                <BotaoNav item={item} ativo={ativo(item.path)} recolhida={recolhida}
                  onClick={() => { navigate(item.path); aoNavegar?.(); }} />
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Lateral fixa: o esqueleto que a tela não tinha */}
      <aside
        className={cn(
          "hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col bg-sidebar transition-[width] duration-200",
          recolhida ? "w-[64px]" : "w-[200px]",
        )}
      >
        <div className={cn(
          "flex items-center shrink-0 border-b border-sidebar-border",
          recolhida ? "justify-center h-16" : "px-5 h-20",
        )}>
          <button
            onClick={() => navigate(inicio)}
            className={cn("flex items-center min-w-0 w-full", recolhida && "justify-center")}
            aria-label="Ir para o início"
          >
            {/* Recolhida, a sigla fica menor que o mínimo do manual (100px): é o que cabe na faixa */}
            <img src={wsaLogoDark} alt="WSA" className={cn("h-auto", recolhida ? "w-[50px]" : "w-[104px]")} />
          </button>
        </div>

        <Navegacao recolhida={recolhida} />

        <div className="p-2 shrink-0 border-t border-sidebar-border space-y-px">
          <Conta recolhida={recolhida} />
          <button
            onClick={alternarMenu}
            className={cn("w-full flex items-center gap-3 h-9 rounded-lg text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors", recolhida ? "justify-center" : "px-3")}
            aria-label={recolhida ? "Expandir navegação" : "Recolher navegação"}
          >
            {recolhida ? <PanelLeft className="w-4 h-4 shrink-0" /> : <PanelLeftClose className="w-4 h-4 shrink-0" />}
            {!recolhida && <span className="text-xs">Recolher</span>}
          </button>
        </div>
      </aside>

      {/* Menu mobile */}
      {menuMobile && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-foreground/40" onClick={() => setMenuMobile(false)} />
          <aside className="relative w-64 bg-sidebar flex flex-col">
            <div className="flex items-center justify-between h-20 px-5 shrink-0">
              <img src={wsaLogoDark} alt="WSA" className="w-[104px] h-auto" />
              <button onClick={() => setMenuMobile(false)} aria-label="Fechar menu">
                <X className="w-5 h-5 text-sidebar-foreground" />
              </button>
            </div>
            <Navegacao recolhida={false} aoNavegar={() => setMenuMobile(false)} />
            <div className="p-2 shrink-0 border-t border-sidebar-border"><Conta recolhida={false} /></div>
          </aside>
        </div>
      )}

      <div className={cn("transition-[padding] duration-200", recolhida ? "lg:pl-[64px]" : "lg:pl-[200px]")}>
        {/* No computador a tela começa direto no conteúdo; no celular, só o botão do menu */}
        <header className="lg:hidden sticky top-0 z-20 h-14 px-4 flex items-center gap-3 bg-background/90 backdrop-blur border-b border-border">
          <button onClick={() => setMenuMobile(true)} className="w-9 h-9 -ml-2 rounded-lg hover:bg-muted flex items-center justify-center" aria-label="Abrir menu">
            <Menu className="w-5 h-5 text-foreground" />
          </button>
          <button onClick={() => navigate(inicio)} aria-label="Ir para o início"><img src={wsaLogo} alt="WSA" className="h-9 w-auto dark:invert" /></button>
          <button onClick={abrirBusca} className="ml-auto w-9 h-9 -mr-2 rounded-lg hover:bg-muted flex items-center justify-center" aria-label="Buscar no painel"><Search className="w-5 h-5 text-foreground" /></button>
        </header>

        <main className="px-4 sm:px-6 pt-4 lg:pt-8 pb-8 w-full max-w-[1400px] mx-auto overflow-x-hidden">{children}</main>
      </div>
      <Busca aberta={busca} abrir={abrirBusca} fechar={() => setBusca(false)} telas={[...base, ...subitens, ...administracao]} />
    </div>
  );
}

function BotaoNav({
  item, ativo, recolhida, onClick,
}: { item: ItemNav; ativo: boolean; recolhida: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      title={recolhida ? item.label : undefined}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "relative w-full flex items-center gap-2.5 h-9 text-[13px] transition-colors",
        recolhida ? "justify-center px-0" : "pl-3 pr-2",
        ativo
          ? "bg-sidebar-accent/70 text-sidebar-accent-foreground font-medium"
          : "text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent/35",
      )}
    >
      {/* Laranja como marcação, não como bloco de cor */}
      {ativo && <span className="absolute left-0 inset-y-0 w-[2px] bg-primary" />}
      <Icon className={cn("w-[17px] h-[17px] shrink-0", ativo ? "text-primary/75" : "opacity-75")} />
      {!recolhida && <span className="truncate">{item.label}</span>}
    </button>
  );
}
