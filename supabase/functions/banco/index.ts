// Edge Function «banco»: puente entre el Dashboard y Enable Banking (PSD2, solo lectura).
// La clave privada de Enable Banking vive aquí como secreto; nunca llega al navegador.
//
// Secretos necesarios (Supabase → Edge Functions → Secrets):
//   EB_APP_ID       ID de la aplicación registrada en enablebanking.com
//   EB_PRIVATE_KEY  contenido completo del fichero .pem que descargaste al registrarla
//   EB_BANCO        (opcional) banco a conectar, como lo nombra Enable Banking; por defecto 'imagin'
// SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
//
// Acciones (POST JSON { accion, ... }, con la sesión del usuario en Authorization):
//   estado       → { conectado, valido_hasta, banco, cuentas, ultimo_sync, saldo, saldo_at }  (sin llamar al banco)
//   saldo        → { saldo, moneda, saldo_at }  (pregunta al banco y lo guarda en bank_links)
//   conectar     { redirect_url, state } → { url }  (abre la autorización en el banco)
//   sesion       { code } → { ok, valido_hasta }  (al volver del banco)
//   movimientos  { desde, hasta? } → { movimientos: [{ date, concepto, importe, ref }] }
//   desconectar  → { ok }

import { createClient } from 'npm:@supabase/supabase-js@2';

const EB_API = 'https://api.enablebanking.com';
// Banco tal como lo nombra Enable Banking (GET /aspsps): 'imagin', 'CaixaBank'…; se cambia con el secreto EB_BANCO
const BANCO = { nombre: Deno.env.get('EB_BANCO') || 'imagin', pais: 'ES' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (datos: unknown, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ── JWT RS256 para la API de Enable Banking ──────────────────────────
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const textoB64url = (s: string) => b64url(new TextEncoder().encode(s));

// Longitud DER y envoltorio PKCS#1 → PKCS#8 (por si el .pem viene como «BEGIN RSA PRIVATE KEY»)
function derLongitud(n: number): number[] {
  if (n < 0x80) return [n];
  const bytes: number[] = [];
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8; }
  return [0x80 | bytes.length, ...bytes];
}
function pkcs1APkcs8(pkcs1: Uint8Array): Uint8Array {
  const algoritmo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]; // rsaEncryption + NULL
  const octetos = [0x04, ...derLongitud(pkcs1.length)];
  const cuerpo = [0x02, 0x01, 0x00, ...algoritmo, ...octetos];           // version 0, algoritmo, OCTET STRING
  const cabecera = new Uint8Array([0x30, ...derLongitud(cuerpo.length + pkcs1.length), ...cuerpo]);
  const res = new Uint8Array(cabecera.length + pkcs1.length);
  res.set(cabecera); res.set(pkcs1, cabecera.length);
  return res;
}

let clave: CryptoKey | null = null;
async function clavePrivada(): Promise<CryptoKey> {
  if (clave) return clave;
  const pem = (Deno.env.get('EB_PRIVATE_KEY') || '').replace(/\\n/g, '\n');
  if (!pem.includes('PRIVATE KEY')) throw new Error('Falta el secreto EB_PRIVATE_KEY');
  const esPkcs1 = pem.includes('BEGIN RSA PRIVATE KEY');
  const base64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  let der = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  if (esPkcs1) der = pkcs1APkcs8(der);
  clave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return clave;
}

async function jwtEnableBanking(): Promise<string> {
  const appId = Deno.env.get('EB_APP_ID');
  if (!appId) throw new Error('Falta el secreto EB_APP_ID');
  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = textoB64url(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: appId }));
  const cuerpo = textoB64url(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: ahora, exp: ahora + 3600 }));
  const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await clavePrivada(), new TextEncoder().encode(`${cabecera}.${cuerpo}`));
  return `${cabecera}.${cuerpo}.${b64url(new Uint8Array(firma))}`;
}

// Cabeceras PSU: le dicen al banco que el usuario está delante (petición iniciada por él),
// así no cuenta en el límite de consultas en segundo plano (~4 al día).
type Psu = Record<string, string>;
function cabecerasPsu(req: Request): Psu {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const h: Psu = {};
  if (ip) h['Psu-Ip-Address'] = ip;
  const ua = req.headers.get('user-agent');
  if (ua) h['Psu-User-Agent'] = ua;
  return h;
}

async function eb(metodo: string, ruta: string, cuerpo?: unknown, psu: Psu = {}) {
  const r = await fetch(EB_API + ruta, {
    method: metodo,
    headers: { Authorization: `Bearer ${await jwtEnableBanking()}`, 'Content-Type': 'application/json', ...psu },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  let datos: any = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  if (!r.ok) {
    const e: any = new Error(`Enable Banking ${r.status}: ${typeof datos === 'string' ? datos : JSON.stringify(datos)}`);
    e.status = r.status; e.datos = datos;
    throw e;
  }
  return datos;
}

// ── Movimientos ──────────────────────────────────────────────────────
// Concepto legible: lo que el banco pone en el concepto o, si no, el nombre del comercio / ordenante
function conceptoDe(t: any): string {
  const nombre = (t.credit_debit_indicator === 'DBIT' ? t.creditor?.name : t.debtor?.name) || '';
  const remesa = (t.remittance_information || []).join(' ').replace(/\s+/g, ' ').trim();
  return (remesa || nombre || t.note || 'Movimiento').slice(0, 120);
}

// Saldo disponible de una cuenta: el «disponible» más reciente que dé el banco y, si no, el contable
const TIPOS_SALDO = ['ITAV', 'CLAV', 'XPCD', 'ITBD', 'CLBD', 'ITBA', 'OPAV', 'OPBD'];
async function saldoDeCuenta(uid: string, psu: Psu) {
  const r = await eb('GET', `/accounts/${encodeURIComponent(uid)}/balances`, undefined, psu);
  const saldos: any[] = r?.balances || [];
  const elegido = TIPOS_SALDO.map(t => saldos.find(s => s.balance_type === t)).find(Boolean) || saldos[0];
  if (!elegido) return null;
  return { importe: Number(elegido.balance_amount?.amount || 0), moneda: elegido.balance_amount?.currency || 'EUR' };
}

async function movimientosDeCuenta(uid: string, desde: string, hasta: string | undefined, psu: Psu) {
  const lista: any[] = [];
  let continuation_key: string | null = null;
  let paginas = 0;
  do {
    const q = new URLSearchParams({ date_from: desde });
    if (hasta) q.set('date_to', hasta);
    if (continuation_key) q.set('continuation_key', continuation_key);
    const r = await eb('GET', `/accounts/${encodeURIComponent(uid)}/transactions?${q}`, undefined, psu);
    lista.push(...(r?.transactions || []));
    continuation_key = r?.continuation_key || null;
  } while (continuation_key && ++paginas < 30);
  return lista
    .filter(t => !t.status || t.status === 'BOOK')          // solo los ya contabilizados (los pendientes cambian)
    .map(t => {
      const importe = Number(t.transaction_amount?.amount || 0);
      return {
        date: t.booking_date || t.value_date || t.transaction_date,
        concepto: conceptoDe(t),
        importe: t.credit_debit_indicator === 'DBIT' ? -Math.abs(importe) : Math.abs(importe),
        ref: t.entry_reference || t.transaction_id || null,
      };
    })
    .filter(m => m.date && m.importe);
}

// ── Servidor ─────────────────────────────────────────────────────────
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: { user } } = await usuario.auth.getUser();
  if (!user) return responder({ error: 'Sin sesión' }, 401);
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  let cuerpo: any = {};
  try { cuerpo = await req.json(); } catch { /* sin cuerpo */ }
  const psu = cabecerasPsu(req);

  try {
    const { data: enlace } = await admin.from('bank_links').select('*').eq('user_id', user.id).maybeSingle();

    switch (cuerpo.accion) {
      case 'estado': {
        const vigente = !!enlace && (!enlace.valid_until || new Date(enlace.valid_until) > new Date());
        return responder({
          conectado: vigente,
          caducado: !!enlace && !vigente,
          valido_hasta: enlace?.valid_until || null,
          banco: enlace?.aspsp || BANCO.nombre,
          cuentas: (enlace?.accounts || []).map((c: any) => c.iban ? '•••• ' + String(c.iban).slice(-4) : c.name || 'Cuenta'),
          ultimo_sync: enlace?.last_sync || null,
          saldo: enlace?.balance ?? null,
          saldo_at: enlace?.balance_at || null,
        });
      }

      case 'saldo': {
        if (!enlace) return responder({ error: 'No hay banco conectado', codigo: 'sin_conexion' }, 409);
        let total = 0, moneda = 'EUR', alguno = false;
        for (const c of enlace.accounts || []) {
          const s = await saldoDeCuenta(c.uid, psu);
          if (s) { total += s.importe; moneda = s.moneda; alguno = true; }
        }
        if (!alguno) return responder({ error: 'El banco no ha dado ningún saldo' }, 502);
        const saldo = Math.round(total * 100) / 100, saldo_at = new Date().toISOString();
        await admin.from('bank_links').update({ balance: saldo, balance_at: saldo_at }).eq('user_id', user.id);
        return responder({ saldo, moneda, saldo_at });
      }

      case 'conectar': {
        if (!cuerpo.redirect_url || !cuerpo.state) return responder({ error: 'Faltan redirect_url o state' }, 400);
        // El banco fija cuánto puede durar el permiso como máximo; pedimos ese máximo
        const { aspsps } = await eb('GET', `/aspsps?country=${BANCO.pais}`);
        const banco = (aspsps || []).find((a: any) => a.name === BANCO.nombre)
          || (aspsps || []).find((a: any) => a.name.toLowerCase() === BANCO.nombre.toLowerCase());
        if (!banco) return responder({ error: `${BANCO.nombre} no aparece en Enable Banking` }, 502);
        const maxSeg = Number(banco.maximum_consent_validity) || 90 * 86400;
        const validoHasta = new Date(Date.now() + (maxSeg - 3600) * 1000).toISOString();
        const r = await eb('POST', '/auth', {
          access: { valid_until: validoHasta },
          aspsp: { name: banco.name, country: BANCO.pais },
          state: cuerpo.state,
          redirect_url: cuerpo.redirect_url,
          psu_type: 'personal',
          language: 'es',
        });
        return responder({ url: r.url });
      }

      case 'sesion': {
        if (!cuerpo.code) return responder({ error: 'Falta code' }, 400);
        const s = await eb('POST', '/sessions', { code: cuerpo.code });
        // Si ya había una sesión anterior, se cierra para no dejar permisos colgando
        if (enlace?.session_id && enlace.session_id !== s.session_id) {
          try { await eb('DELETE', `/sessions/${enlace.session_id}`); } catch { /* ya caducada */ }
        }
        const cuentas = (s.accounts || []).map((c: any) => ({ uid: c.uid, iban: c.account_id?.iban || null, name: c.name || null }));
        const fila = {
          user_id: user.id,
          session_id: s.session_id,
          accounts: cuentas,
          valid_until: s.access?.valid_until || null,
          aspsp: s.aspsp?.name || BANCO.nombre,
          last_sync: null,
        };
        const { error } = await admin.from('bank_links').upsert(fila);
        if (error) throw error;
        return responder({ ok: true, valido_hasta: fila.valid_until, cuentas: cuentas.length });
      }

      case 'movimientos': {
        if (!enlace) return responder({ error: 'No hay banco conectado', codigo: 'sin_conexion' }, 409);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cuerpo.desde || '')) return responder({ error: 'Falta desde (AAAA-MM-DD)' }, 400);
        const movimientos: any[] = [];
        for (const c of enlace.accounts || []) {
          movimientos.push(...await movimientosDeCuenta(c.uid, cuerpo.desde, cuerpo.hasta, psu));
        }
        movimientos.sort((a, b) => a.date.localeCompare(b.date));
        await admin.from('bank_links').update({ last_sync: new Date().toISOString().slice(0, 10) }).eq('user_id', user.id);
        return responder({ movimientos });
      }

      case 'desconectar': {
        if (enlace?.session_id) {
          try { await eb('DELETE', `/sessions/${enlace.session_id}`); } catch { /* ya caducada */ }
        }
        await admin.from('bank_links').delete().eq('user_id', user.id);
        return responder({ ok: true });
      }

      default:
        return responder({ error: 'Acción desconocida' }, 400);
    }
  } catch (err: any) {
    console.error(err);
    // Permiso caducado o revocado en el banco → el cliente ofrece reconectar
    const caducado = err?.status === 401 || err?.status === 403
      || /expired|revoked|invalid.*session|EXPIRED_SESSION|CLOSED_SESSION/i.test(String(err?.message));
    return responder({ error: String(err?.message || err), codigo: caducado ? 'caducado' : 'error' }, caducado ? 409 : 500);
  }
});
