import { useCallback, useEffect, useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { Acao, Escolha, FOCO, Titulo } from "@/components/minimal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { linkDeSenha } from "@/lib/acesso";
import { cn } from "@/lib/utils";

const ACESSOS: [string, string, string][] = [
  ["admin", "Administrador", "Vê tudo, atualiza dados, muda configurações e gerencia usuários"],
  ["viewer", "Visualizador", "Vê todas as telas, sem a parte de Administração"],
  ["indicadores", "Indicadores e processos", "Vê Indicadores e os processos publicados"],
];
// Perfis antigos: não são oferecidos, mas continuam legíveis para quem já tem
const ANTIGOS: Record<string, string> = { gestao: "Gestão", socio: "Sócio", operacional: "Operacional" };

interface Usuario { user_id: string; name: string; email: string; is_active: boolean; role: string | null }
interface Acesso { ultimoAcesso: string | null; bloqueado: boolean }
interface Link { nome: string; url: string }
const montarLink = (nome: string, j: { chave?: string; email?: string }): Link | null => (j.chave ? { nome, url: linkDeSenha(window.location.origin, j.chave, j.email ?? "") } : null);

async function chamarUsuarios(corpo?: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/usuarios", {
    method: corpo ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!j?.ok) throw new Error(j?.erro || "Não foi possível concluir. Tente de novo.");
  return j;
}

function quando(iso: string | null | undefined) {
  if (iso === undefined) return "";
  if (!iso) return "nunca entrou";
  const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  const n = Math.round((Date.parse(dia(new Date())) - Date.parse(dia(new Date(iso)))) / 864e5);
  return n <= 0 ? "hoje" : n === 1 ? "ontem" : n < 30 ? `há ${n} dias` : new Date(iso).toLocaleDateString("pt-BR");
}

/** Aba "Usuários" de Configurações: quem entra no painel e o que cada um vê. */
export default function Users() {
  const { user } = useAuth();
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null);
  const [acessos, setAcessos] = useState<Record<string, Acesso> | null>(null);
  const [criando, setCriando] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [link, setLink] = useState<Link | null>(null);

  const carregar = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from("profiles").select("user_id,name,email,is_active").order("name"),
      supabase.from("user_roles").select("user_id,role"),
    ]);
    if (p.error || r.error) {
      setMensagem({ texto: "Não foi possível carregar os usuários. Recarregue a página.", erro: true });
      setUsuarios((v) => v ?? []);
      return;
    }
    const papel = new Map((r.data ?? []).map((x) => [x.user_id, x.role as string]));
    setUsuarios((p.data ?? []).map((x) => ({ ...x, role: papel.get(x.user_id) ?? null }))
      .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name, "pt-BR")));
    // O último acesso é um complemento: se falhar, a lista continua funcionando
    chamarUsuarios().then((j) => setAcessos(j.usuarios)).catch(() => setAcessos(null));
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const executar = async (id: string, acao: () => Promise<string>) => {
    setSalvando(id);
    setMensagem(null);
    try {
      setMensagem({ texto: await acao() });
    } catch (e) {
      setMensagem({ texto: e instanceof Error ? e.message : "Não foi possível salvar.", erro: true });
    }
    await carregar();
    setSalvando(null);
  };

  const mudarAcesso = (u: Usuario, role: string) => executar(u.user_id, async () => {
    const db = supabase as any; // "indicadores" ainda não está nos tipos gerados
    const { data, error } = u.role
      ? await db.from("user_roles").update({ role }).eq("user_id", u.user_id).select("user_id")
      : await db.from("user_roles").insert({ user_id: u.user_id, role, assigned_by: user?.id }).select("user_id");
    if (error || !data?.length) throw new Error(`Não foi possível mudar o acesso de ${u.name}.`);
    return `${u.name} agora é ${ACESSOS.find(([id]) => id === role)?.[1] ?? role}.`;
  });

  const mudarStatus = (u: Usuario, ativar: boolean) => executar(u.user_id, async () => {
    await chamarUsuarios({ acao: ativar ? "ativar" : "desativar", id: u.user_id });
    return ativar ? `${u.name} pode entrar no painel de novo.` : `${u.name} não entra mais no painel.`;
  });

  const gerarLink = async (u: Usuario) => {
    setSalvando(u.user_id);
    setMensagem(null);
    try {
      setLink(montarLink(u.name, await chamarUsuarios({ acao: "link", id: u.user_id })));
    } catch (e) {
      setMensagem({ texto: e instanceof Error ? e.message : "Não foi possível gerar o link.", erro: true });
    }
    setSalvando(null);
  };

  const ativos = usuarios?.filter((u) => u.is_active).length ?? 0;

  return (
      <div className="space-y-10">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p role="status" className={cn("text-[13px]", mensagem?.erro ? "text-destructive dark:text-red-400" : "text-muted-foreground")}>
              {mensagem?.texto ?? (usuarios ? `${ativos} com acesso ao painel` : "Carregando…")}
            </p>
          <Acao icone={criando ? X : UserPlus} onClick={() => { setCriando(!criando); setMensagem(null); }}>{criando ? "Fechar" : "Novo usuário"}</Acao>
        </header>

        {criando && (
          <NovoUsuario onPronto={async (texto, novo) => { setCriando(false); setMensagem({ texto }); setLink(novo); await carregar(); }} />
        )}
        <EnviarLink link={link} aoFechar={() => setLink(null)} />

        {!!usuarios?.length && (
          <section>
            <div className="hidden md:grid grid-cols-[minmax(0,1fr)_180px_110px_100px_60px] gap-x-6 pb-2 text-xs text-muted-foreground border-b border-border">
              <span>Pessoa</span><span>Acesso</span><span>Última entrada</span><span>Senha</span><span className="text-right">Ativo</span>
            </div>
            {usuarios.map((u) => {
              const eu = u.user_id === user?.id;
              const a = acessos?.[u.user_id];
              const falta = !u.is_active && a && !a.bloqueado; // desativado antes de o painel bloquear o login
              return (
                <div key={u.user_id} aria-busy={salvando === u.user_id}
                  className={cn("grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_180px_110px_100px_60px] gap-x-6 gap-y-1 items-center py-3 border-b border-border/60 transition-opacity", salvando === u.user_id && "opacity-50 pointer-events-none")}>
                  <div className="min-w-0">
                    <p className={cn("text-sm truncate", u.is_active ? "text-foreground" : "text-muted-foreground")}>{u.name}{eu && <span className="text-muted-foreground"> (você)</span>}</p>
                    <p className="text-[13px] text-muted-foreground truncate">{u.email}</p>
                    {falta && (
                      <p className="text-[13px] text-destructive dark:text-red-400">
                        O login ainda não está bloqueado.{" "}
                        <button onClick={() => mudarStatus(u, false)} className={cn("underline underline-offset-4", FOCO)}>Bloquear</button>
                      </p>
                    )}
                  </div>
                  <div className="order-last md:order-none">
                    {eu ? <span className="text-[13px] text-muted-foreground">{ACESSOS.find(([id]) => id === u.role)?.[1] ?? "Administrador"}</span> : (
                      <Escolha rotulo={`Acesso de ${u.name}`} valor={u.role ?? ""} vazio="Escolher acesso" semVazio onChange={(x) => x !== u.role && mudarAcesso(u, x)}
                        opcoes={[...ACESSOS.map(([id, nome]) => [id, nome] as [string, string]), ...(u.role && ANTIGOS[u.role] ? [[u.role, ANTIGOS[u.role]] as [string, string]] : [])]} />
                    )}
                  </div>
                  <span className="hidden md:block text-[13px] text-muted-foreground tabular-nums">{quando(a?.ultimoAcesso)}</span>
                  <div className="order-last md:order-none justify-self-end md:justify-self-start">
                    {u.is_active && <button type="button" onClick={() => gerarLink(u)} aria-label={`Gerar link para ${u.name} criar a senha`} title="A pessoa abre o link e escolhe a própria senha"
                      className={cn("text-[13px] text-muted-foreground hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap", FOCO)}>Gerar link</button>}
                  </div>
                  <div className="flex justify-end">
                    <Switch checked={u.is_active} disabled={eu} onCheckedChange={(x) => mudarStatus(u, x)}
                      aria-label={`${u.name} ativo`} title={eu ? "Você não pode desativar o próprio acesso" : u.is_active ? "Desativar bloqueia o login" : "Ativar libera o login"} />
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <details className="text-[13px] text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground w-fit">O que cada acesso permite</summary>
          <ul className="mt-3 space-y-1.5 max-w-[75ch]">
            {ACESSOS.map(([id, nome, texto]) => <li key={id}><span className="text-foreground">{nome}:</span> {texto}.</li>)}
          </ul>
        </details>
      </div>
  );
}

/** O painel não manda e-mail: quem administra copia o link e envia para a pessoa. */
function EnviarLink({ link, aoFechar }: { link: Link | null; aoFechar: () => void }) {
  const [copiado, setCopiado] = useState("");
  const campo = useRef<HTMLInputElement>(null), botao = useRef<HTMLButtonElement>(null);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link!.url); } catch { campo.current!.select(); document.execCommand("copy"); }
    setCopiado(link!.url);
  };
  return (
    <Dialog open={!!link} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent onOpenAutoFocus={(e) => { e.preventDefault(); botao.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle className="leading-snug pr-6">Link para {link?.nome} criar a senha</DialogTitle>
          <DialogDescription>Mande só para a pessoa. Vale por 1 hora e uma vez só.</DialogDescription>
        </DialogHeader>
        <Input ref={campo} readOnly value={link?.url ?? ""} aria-label="Link para criar a senha" onFocus={(e) => e.target.select()} className="text-[13px] text-muted-foreground" />
        <DialogFooter><Button ref={botao} onClick={copiar}>{copiado && copiado === link?.url ? "Copiado" : "Copiar link"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NovoUsuario({ onPronto }: { onPronto: (texto: string, link: Link | null) => void }) {
  const [f, setF] = useState({ nome: "", email: "", perfil: "viewer" });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const j = await chamarUsuarios({ acao: "criar", ...f });
      onPronto(j.aviso ?? `${f.nome.trim()} já tem acesso. Falta criar a senha, pelo link.`, montarLink(f.nome.trim(), j));
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível criar o usuário.");
      setEnviando(false);
    }
  };

  const campo = (id: "nome" | "email", rotulo: string, extra: React.ComponentProps<typeof Input>) => (
    <div className="space-y-1.5">
      <Label htmlFor={`novo-${id}`} className="text-[13px] font-normal text-muted-foreground">{rotulo}</Label>
      <Input id={`novo-${id}`} value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value })} required disabled={enviando} {...extra} />
    </div>
  );

  return (
    <form onSubmit={criar} className="border-y border-border py-6 space-y-5">
      <Titulo>Novo usuário</Titulo>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {campo("nome", "Nome", { autoFocus: true, autoComplete: "off" })}
        {campo("email", "E-mail", { type: "email", autoComplete: "off" })}
      </div>
      <fieldset className="space-y-2" disabled={enviando}>
        <legend className="text-[13px] text-muted-foreground mb-2">Acesso</legend>
        {ACESSOS.map(([id, nome, texto]) => (
          <label key={id} className="flex items-baseline gap-2.5 text-[13px] cursor-pointer w-fit">
            <input type="radio" name="acesso" value={id} checked={f.perfil === id} onChange={() => setF({ ...f, perfil: id })} className="accent-primary translate-y-[2px]" />
            <span><span className="text-foreground">{nome}</span> <span className="text-muted-foreground">{texto}</span></span>
          </label>
        ))}
      </fieldset>
      {erro && <p role="alert" className="text-[13px] text-destructive dark:text-red-400">{erro}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="sm" disabled={enviando}>{enviando ? "Criando…" : "Criar usuário"}</Button>
        <p className="text-[13px] text-muted-foreground">Você recebe um link para mandar, e a pessoa escolhe a própria senha.</p>
      </div>
    </form>
  );
}

