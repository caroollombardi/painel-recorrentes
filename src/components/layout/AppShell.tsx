import { lazy, ReactNode, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Home, Users, Filter as FunnelIcon, Settings as SettingsIcon, PanelLeftClose, PanelLeft, Menu, X, Gauge, Loader2, FolderKanban, Moon, Sun, LogOut, Search, Workflow, Network, Library, ListChecks,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/use-theme";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { nomeDoEmail } from "@/lib/nomes";
import { cn } from "@/lib/utils";
import { ATALHO, Busca } from "./Busca";
import wsaLogo from "@/assets/wsa-logo.png";
import wsaLogoDark from "@/assets/wsa-logo-dark.png";

// O número ao lado de Decisões lê os processos: só baixa quando o módulo está aberto
const FaltaDecidir = lazy(() => import("./FaltaDecidir"));

interface ItemNav {
  label: string;
  icon: typeof Home;
  path: string;
  restrito?: "admin" | "gestao" | "cuida"; // cuida: quem vê todos os processos (administrador, gestão e sócios)
}

// O menu segue o caminho do cliente (chega, vira projeto, fica mensal) e depois a gestão. O espaço entre os grupos faz o papel dos títulos.
const INICIO: ItemNav = { label: "Início", icon: Home, path: "/" };
const CLIENTES: ItemNav[] = [
  { label: "Funil de prospecção", icon: FunnelIcon, path: "/prospeccao" },
  { label: "Carteira de projetos", icon: FolderKanban, path: "/carteira" },
  { label: "Clientes recorrentes", icon: Users, path: "/recorrentes" },
];
const GESTAO: ItemNav[] = [
  { label: "Indicadores", icon: Gauge, path: "/indicadores" },
  { label: "Processos", icon: Workflow, path: "/processos" },
];
// Aparecem abaixo de Processos quando o módulo está aberto
const PROCESSOS: ItemNav[] = [
  { label: "Cadeia de valor", icon: Network, path: "/processos/cadeia" },
  { label: "Biblioteca", icon: Library, path: "/processos/biblioteca" },
  { label: "Decisões", icon: ListChecks, path: "/processos/decisoes", restrito: "cuida" },
];
const CONFIGURACOES: ItemNav = { label: "Configurações", icon: SettingsIcon, path: "/settings", restrito: "admin" };
// Telas que ficam dentro de outras: não ocupam o menu, mas a busca encontra
const DENTRO: Omit<ItemNav, "icon">[] = [
  { label: "Registros na junta", path: "/indicadores?ver=registros" },
  { label: "Eficiência", path: "/indicadores?ver=eficiencia" },
  { label: "Áreas e temas dos processos", path: "/processos/estrutura", restrito: "gestao" },
  { label: "Usuários", path: "/settings?aba=usuarios", restrito: "admin" },
  { label: "Cópia de segurança", path: "/settings?aba=copia", restrito: "admin" },
];

// O menu é montado de novo a cada tela: sem guardar a escolha, ele reabria ao navegar
const CHAVE_MENU = "wsa_menu_recolhido";
const lerMenu = () => { try { return localStorage.getItem(CHAVE_MENU) === "1"; } catch { return false; } };

const ALTURA_LOGO = "clamp(60px, 11dvh, 80px)";
const largura = (recolhida: boolean) => (recolhida ? "w-[64px]" : "w-[200px]");
/** Recolhida, a sigla fica menor que o mínimo do manual (100px): é o que cabe na faixa. */
const siglaDoMenu = (recolhida: boolean) => <img src={wsaLogoDark} alt="WSA" className={cn("h-auto", recolhida ? "w-[50px]" : "w-[104px]")} />;
const topoDoMenu = (recolhida: boolean, dentro: ReactNode) => (
  <div className={cn("flex items-center shrink-0 border-b border-sidebar-border", recolhida ? "justify-center" : "px-5")} style={{ height: ALTURA_LOGO }}>{dentro}</div>
);

/** Enquanto uma tela abre, o menu já ocupa o lugar dele. Sem isto, tudo piscava em branco entre o login e o painel. */
export function Carregando() {
  const { user } = useAuth();
  const [recolhida] = useState(lerMenu);
  return (
    <div className="min-h-dvh flex bg-background">
      {user && <div className={cn("hidden lg:block shrink-0 bg-sidebar", largura(recolhida))}>{topoDoMenu(recolhida, siglaDoMenu(recolhida))}</div>}
      <div role="status" aria-label="Carregando" className="flex-1 flex items-center justify-center"><Loader2 aria-hidden className="w-6 h-6 animate-spin text-primary" /></div>
    </div>
  );
}

/** A parte do menu que pode rolar, sem barra de rolagem. Se algum item ficar fora da tela, aquele lado aparece esmaecido. */
function AreaDoMenu({ linha, children }: { linha: string; children: ReactNode }) {
  const area = useRef<HTMLElement>(null);
  const [fora, setFora] = useState({ acima: false, abaixo: false });
  const medir = useCallback(() => {
    const e = area.current;
    if (!e) return;
    const acima = e.scrollTop > 1, abaixo = e.scrollHeight - e.clientHeight - e.scrollTop > 1;
    setFora((f) => (f.acima === acima && f.abaixo === abaixo ? f : { acima, abaixo }));
  }, []);
  useEffect(() => {
    const e = area.current!, aberto = e.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    // O item da tela aberta aparece mesmo quando o menu não cabe inteiro
    if (aberto) e.scrollTop += Math.max(0, aberto.bottom + ESMAECE - e.getBoundingClientRect().bottom);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(e);
    return () => o.disconnect();
  }, [medir]);
  const borda = (some: boolean) => (some ? "transparent" : "#000");
  const mascara = fora.acima || fora.abaixo ? `linear-gradient(to bottom, ${borda(fora.acima)}, #000 ${ESMAECE}px, #000 calc(100% - ${ESMAECE}px), ${borda(fora.abaixo)})` : undefined;
  return (
    <nav ref={area} onScroll={medir} aria-label="Menu" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ "--linha": linha, maskImage: mascara, WebkitMaskImage: mascara } as CSSProperties}>{children}</nav>
  );
}
const ESMAECE = 28;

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

  // Perfil "indicadores" só enxerga Indicadores e Processos.
  const inicio = somenteIndicadores ? "/indicadores" : "/";
  const pode = ({ restrito }: Pick<ItemNav, "restrito">) => !restrito || isAdmin || (restrito !== "admin" && hasRole("gestao")) || (restrito === "cuida" && hasRole("socio"));
  const blocos = somenteIndicadores ? [GESTAO] : [[INICIO], CLIENTES, GESTAO];
  const subitens = PROCESSOS.filter(pode), emProcessos = pathname.startsWith("/processos");
  const ativo = (path: string) => (path === "/" ? pathname === "/"
    : path === "/processos" ? emProcessos && !subitens.some((i) => pathname.startsWith(i.path)) : pathname.startsWith(path));
  const telas = [...blocos.flat(), ...subitens, ...DENTRO.filter((i) => pode(i) && !(somenteIndicadores && i.path.endsWith("registros"))), ...(pode(CONFIGURACOES) ? [CONFIGURACOES] : [])];

  const email = user?.email ?? "";
  const nome = String(user?.user_metadata?.name || nomeDoEmail(email) || "Conta");
  const iniciais = (nome.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("") || "?").toUpperCase();

  // No computador, a altura de cada item se ajusta à janela para o menu caber inteiro. No celular, fica do tamanho do dedo.
  const linhas = blocos.flat().length + (emProcessos ? subitens.length : 0) + 2; // os 2 são a busca e Configurações
  const alturaDaLinha = `clamp(26px, calc((100dvh - ${ALTURA_LOGO} - ${recolhida ? 160 : 124}px) / ${linhas}), 36px)`; // 124: rodapé e respiros; recolhido, o rodapé empilha

  const Conta = ({ recolhida }: { recolhida: boolean }) => (
    <DropdownMenu>
      <DropdownMenuTrigger title={recolhida ? nome : undefined} aria-label={`Conta de ${nome}`}
        className={cn("w-full min-w-0 flex items-center gap-2 h-10 rounded-lg text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          recolhida ? "justify-center" : "px-1.5")}>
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

  // Função, e não componente: assim o menu não é montado de novo (nem volta ao topo) quando algo muda na tela
  const itensDoMenu = ({ aoNavegar, recolhida, linha }: { aoNavegar?: () => void; recolhida: boolean; linha: string }) => {
    const botao = (item: ItemNav, sub = false) => (
      <BotaoNav item={item} ativo={ativo(item.path)} sub={sub} aberto={item.path === "/processos" && emProcessos} recolhida={recolhida} onClick={() => { navigate(item.path); aoNavegar?.(); }}>
        {item.path === "/processos/decisoes" && !recolhida && <Suspense fallback={null}><FaltaDecidir /></Suspense>}
      </BotaoNav>
    );
    return (
      <>
        <AreaDoMenu linha={linha}>
          <button type="button" onClick={() => { aoNavegar?.(); abrirBusca(); }} title={recolhida ? `Buscar (${ATALHO})` : undefined} aria-label="Buscar no painel"
            className={cn("mx-2 w-[calc(100%-16px)] flex items-center gap-2.5 h-[var(--linha)] rounded-md text-[13px] text-sidebar-foreground bg-sidebar-accent/50 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors", ANEL, recolhida ? "justify-center" : "pl-1 pr-2")}>
            <Search className="w-[17px] h-[17px] shrink-0 opacity-75" />
            {!recolhida && <><span className="flex-1 text-left">Buscar</span><span aria-hidden className="hidden lg:inline text-[11px] opacity-75">{ATALHO}</span></>}
          </button>
          {blocos.map((itens) => (
            <ul key={itens[0].path} className="mt-3 space-y-px">{itens.map((item) => (
              <li key={item.path}>
                {botao(item)}
                {item.path === "/processos" && emProcessos && (
                  <ul className={cn("mt-px", !recolhida && "ml-5 border-l border-sidebar-border")}>{subitens.map((s) => <li key={s.path}>{botao(s, true)}</li>)}</ul>
                )}
              </li>
            ))}</ul>
          ))}
        </AreaDoMenu>
        {pode(CONFIGURACOES) && <div className="shrink-0 pb-1" style={{ "--linha": linha } as CSSProperties}>{botao(CONFIGURACOES)}</div>}
      </>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Lateral fixa: o esqueleto que a tela não tinha */}
      <aside
        className={cn(
          "hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col bg-sidebar transition-[width] duration-200",
          largura(recolhida),
        )}
      >
        {topoDoMenu(recolhida, (
          <button onClick={() => navigate(inicio)} className={cn("flex items-center min-w-0 w-full", recolhida && "justify-center")} aria-label="Ir para o início">{siglaDoMenu(recolhida)}</button>
        ))}

        {itensDoMenu({ recolhida, linha: alturaDaLinha })}

        <div className={cn("p-2 shrink-0 border-t border-sidebar-border flex items-center", recolhida && "flex-col")}>
          <Conta recolhida={recolhida} />
          <button
            onClick={alternarMenu}
            className="w-8 h-9 shrink-0 flex items-center justify-center rounded-lg text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            title={recolhida ? "Expandir menu" : "Recolher menu"}
            aria-label={recolhida ? "Expandir menu" : "Recolher menu"}
          >
            {recolhida ? <PanelLeft className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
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
            {itensDoMenu({ recolhida: false, linha: "40px", aoNavegar: () => setMenuMobile(false) })}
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
      <Busca aberta={busca} abrir={abrirBusca} fechar={() => setBusca(false)} telas={telas} />
    </div>
  );
}

const ANEL = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50";

function BotaoNav({
  item, ativo, sub, aberto, recolhida, onClick, children,
}: { item: ItemNav; ativo: boolean; /** Fica dentro de outro item: sem ícone, preso à linha do grupo. */ sub: boolean; /** Uma tela de dentro dele está aberta. */ aberto: boolean; recolhida: boolean; onClick: () => void; children?: ReactNode }) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      title={recolhida ? item.label : undefined}
      aria-label={recolhida ? item.label : undefined}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "relative w-full flex items-center gap-2.5 text-[13px] text-left transition-colors", ANEL,
        sub ? "h-[calc(var(--linha)-3px)]" : "h-[var(--linha)]",
        recolhida ? "justify-center px-0" : sub ? "pl-[18px] pr-3" : "pl-3 pr-3",
        ativo
          ? "bg-sidebar-accent/70 text-sidebar-accent-foreground font-medium"
          : cn("hover:text-sidebar-accent-foreground hover:bg-sidebar-accent/35", aberto ? "text-sidebar-accent-foreground" : "text-sidebar-foreground"),
      )}
    >
      {/* Laranja como marcação, não como bloco de cor */}
      {ativo && <span className={cn("absolute inset-y-0 w-[2px] bg-primary", sub && !recolhida ? "-left-px" : "left-0")} />}
      {(!sub || recolhida) && <Icon className={cn("shrink-0", sub ? "w-[15px] h-[15px]" : "w-[17px] h-[17px]", ativo ? "text-primary/75" : sub ? "opacity-60" : "opacity-75")} />}
      {!recolhida && <span className="flex-1 min-w-0 truncate">{item.label}</span>}
      {children}
    </button>
  );
}
