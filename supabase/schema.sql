-- ============================================================================
-- KORAFIN · Esquema completo de Supabase (PostgreSQL + Auth + RLS)
-- Ejecutar en Supabase -> SQL Editor
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLAS PRINCIPALES
-- ----------------------------------------------------------------------------

create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  email text not null unique,
  fecha_creacion timestamptz not null default now()
);

create table if not exists public.hogares (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  dia_proximo_sueldo smallint not null default 28 check (dia_proximo_sueldo between 1 and 28),
  ingreso_mensual_esperado numeric(12,2) not null default 0 check (ingreso_mensual_esperado >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.miembros_hogar (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  rol text not null check (rol in ('admin', 'pareja')),
  joined_at timestamptz not null default now(),
  unique (hogar_id, usuario_id)
);

create table if not exists public.invitaciones_hogar (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  email_invitado text not null,
  invitado_por uuid not null references public.usuarios(id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'revocada')),
  created_at timestamptz not null default now()
);

create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  nombre text not null,
  tipo text not null check (tipo in ('gasto', 'ingreso', 'ambos')),
  es_sistema boolean not null default false,
  deleted_at timestamptz
);

create table if not exists public.tarjetas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  nombre text not null,
  banco text not null,
  red text not null check (red in ('Visa', 'Mastercard', 'Amex')),
  ultimos4 char(4) not null check (ultimos4 ~ '^[0-9]{4}$'),
  fecha_cierre smallint not null check (fecha_cierre between 1 and 31),
  fecha_vencimiento smallint not null check (fecha_vencimiento between 1 and 31),
  titular text not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.compras_cuotas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  tarjeta_id uuid not null references public.tarjetas(id) on delete restrict,
  descripcion text not null,
  importe_total numeric(12,2) not null check (importe_total > 0),
  cuotas_totales smallint not null check (cuotas_totales between 2 and 36),
  cuotas_restantes smallint not null check (cuotas_restantes >= 0),
  valor_cuota numeric(12,2) not null check (valor_cuota > 0),
  fecha_compra date not null,
  creado_por uuid not null references public.usuarios(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.movimientos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  tipo text not null check (tipo in ('ingreso', 'gasto')),
  importe numeric(12,2) not null check (importe > 0),
  descripcion text not null,
  comercio text not null default '',
  categoria_id uuid not null references public.categorias(id),
  medio_pago text not null default 'contado' check (medio_pago in ('contado', 'tarjeta')),
  tarjeta_id uuid references public.tarjetas(id),
  compra_cuota_id uuid references public.compras_cuotas(id),
  cuotas smallint not null default 1 check (cuotas >= 1),
  fecha date not null,
  creado_por uuid not null references public.usuarios(id),
  origen_voz boolean not null default false,
  habito_aplicado boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.habitos_consumo (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references public.hogares(id) on delete cascade,
  palabra_clave text not null,
  categoria_id uuid not null references public.categorias(id),
  tarjeta_id uuid references public.tarjetas(id),
  veces_aplicado integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (hogar_id, palabra_clave)
);

-- Índices para consultas rápidas de dashboard e historial
create index if not exists idx_miembros_usuario on public.miembros_hogar(usuario_id);
create index if not exists idx_miembros_hogar on public.miembros_hogar(hogar_id);
create index if not exists idx_movimientos_hogar_fecha on public.movimientos(hogar_id, fecha desc) where deleted_at is null;
create index if not exists idx_tarjetas_hogar on public.tarjetas(hogar_id) where deleted_at is null;
create index if not exists idx_compras_cuotas_hogar_tarjeta on public.compras_cuotas(hogar_id, tarjeta_id) where deleted_at is null;
create index if not exists idx_invitaciones_email on public.invitaciones_hogar(lower(email_invitado)) where estado = 'pendiente';

-- ----------------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES DE SEGURIDAD Y REGLAS DE NEGOCIO
-- ----------------------------------------------------------------------------

create or replace function public.es_miembro_hogar(target_hogar_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.miembros_hogar mh
    where mh.hogar_id = target_hogar_id
      and mh.usuario_id = auth.uid()
  );
$$;

create or replace function public.es_admin_hogar(target_hogar_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.miembros_hogar mh
    where mh.hogar_id = target_hogar_id
      and mh.usuario_id = auth.uid()
      and mh.rol = 'admin'
  );
$$;

-- Regla del PRD: máximo 2 miembros por hogar en MVP
create or replace function public.validar_maximo_dos_miembros()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cantidad_actual integer;
begin
  select count(*) into cantidad_actual
  from public.miembros_hogar
  where hogar_id = new.hogar_id;

  if cantidad_actual >= 2 then
    raise exception 'Cada hogar admite un máximo de 2 miembros en esta versión.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validar_maximo_dos_miembros on public.miembros_hogar;
create trigger trg_validar_maximo_dos_miembros
before insert on public.miembros_hogar
for each row execute function public.validar_maximo_dos_miembros();

-- Bootstrap automático de perfil y hogar limpio al crear cuenta en Supabase Auth
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_hogar_id uuid;
begin
  v_nombre := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''),
    split_part(coalesce(new.email, 'Usuario'), '@', 1)
  );

  insert into public.usuarios (id, nombre, email)
  values (new.id, v_nombre, lower(new.email))
  on conflict (id) do update set nombre = excluded.nombre, email = excluded.email;

  insert into public.hogares (nombre, dia_proximo_sueldo, ingreso_mensual_esperado)
  values ('Hogar de ' || v_nombre, 28, 0)
  returning id into v_hogar_id;

  insert into public.miembros_hogar (hogar_id, usuario_id, rol)
  values (v_hogar_id, new.id, 'admin');

  insert into public.categorias (hogar_id, nombre, tipo, es_sistema) values
    (v_hogar_id, 'Supermercado', 'gasto', false),
    (v_hogar_id, 'Salidas y Café', 'gasto', false),
    (v_hogar_id, 'Hogar y Servicios', 'gasto', false),
    (v_hogar_id, 'Transporte', 'gasto', false),
    (v_hogar_id, 'Compras y Tecnología', 'gasto', false),
    (v_hogar_id, 'Salud y Farmacia', 'gasto', false),
    (v_hogar_id, 'Sueldo', 'ingreso', false),
    (v_hogar_id, 'Ingresos Extra', 'ingreso', false),
    (v_hogar_id, 'Otros', 'ambos', true);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- Inicialización segura bajo demanda si el usuario ya existía en auth.users antes de correr este script
create or replace function public.asegurar_hogar_usuario()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_nombre text;
  v_hogar_id uuid;
begin
  if v_user_id is null then
    raise exception 'Debés iniciar sesión primero.';
  end if;

  select email, coalesce(nullif(trim(raw_user_meta_data ->> 'nombre'), ''), split_part(coalesce(email, 'Usuario'), '@', 1))
  into v_email, v_nombre
  from auth.users
  where id = v_user_id;

  insert into public.usuarios (id, nombre, email)
  values (v_user_id, v_nombre, lower(v_email))
  on conflict (id) do update set nombre = excluded.nombre, email = excluded.email;

  select hogar_id into v_hogar_id
  from public.miembros_hogar
  where usuario_id = v_user_id
  limit 1;

  if v_hogar_id is not null then
    return v_hogar_id;
  end if;

  insert into public.hogares (nombre, dia_proximo_sueldo, ingreso_mensual_esperado)
  values ('Hogar de ' || v_nombre, 28, 0)
  returning id into v_hogar_id;

  insert into public.miembros_hogar (hogar_id, usuario_id, rol)
  values (v_hogar_id, v_user_id, 'admin');

  insert into public.categorias (hogar_id, nombre, tipo, es_sistema) values
    (v_hogar_id, 'Supermercado', 'gasto', false),
    (v_hogar_id, 'Salidas y Café', 'gasto', false),
    (v_hogar_id, 'Hogar y Servicios', 'gasto', false),
    (v_hogar_id, 'Transporte', 'gasto', false),
    (v_hogar_id, 'Compras y Tecnología', 'gasto', false),
    (v_hogar_id, 'Salud y Farmacia', 'gasto', false),
    (v_hogar_id, 'Sueldo', 'ingreso', false),
    (v_hogar_id, 'Ingresos Extra', 'ingreso', false),
    (v_hogar_id, 'Otros', 'ambos', true);

  return v_hogar_id;
end;
$$;

-- Aceptar invitación de pareja de forma atómica y segura
create or replace function public.aceptar_invitacion_hogar(p_invitacion_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_inv public.invitaciones_hogar%rowtype;
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Debés iniciar sesión para aceptar la invitación.';
  end if;

  select lower(email) into v_user_email from public.usuarios where id = v_user_id;

  select * into v_inv
  from public.invitaciones_hogar
  where id = p_invitacion_id
    and estado = 'pendiente'
  for update;

  if not found then
    raise exception 'La invitación no existe o ya no está pendiente.';
  end if;

  if lower(v_inv.email_invitado) <> v_user_email then
    raise exception 'Esta invitación corresponde a otro correo electrónico.';
  end if;

  select count(*) into v_count
  from public.miembros_hogar
  where hogar_id = v_inv.hogar_id;

  if v_count >= 2 then
    raise exception 'El hogar compartido ya alcanzó el límite de 2 integrantes.';
  end if;

  delete from public.miembros_hogar where usuario_id = v_user_id;

  insert into public.miembros_hogar (hogar_id, usuario_id, rol)
  values (v_inv.hogar_id, v_user_id, 'pareja');

  update public.invitaciones_hogar
  set estado = 'aceptada'
  where id = v_inv.id;

  return v_inv.hogar_id;
end;
$$;

-- Impedir reasignar creado_por en actualizaciones (evita bypass de RLS en borrado lógico)
create or replace function public.proteger_creado_por()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.creado_por <> old.creado_por then
    raise exception 'No se puede modificar el autor original del registro.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_creado_por_movimientos on public.movimientos;
create trigger trg_proteger_creado_por_movimientos
before update on public.movimientos
for each row execute function public.proteger_creado_por();

drop trigger if exists trg_proteger_creado_por_cuotas on public.compras_cuotas;
create trigger trg_proteger_creado_por_cuotas
before update on public.compras_cuotas
for each row execute function public.proteger_creado_por();

-- Validar que categoría, tarjeta y compra en cuotas pertenezcan al mismo hogar
create or replace function public.validar_referencias_hogar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name in ('movimientos', 'habitos_consumo') then
    if not exists (
      select 1 from public.categorias c
      where c.id = new.categoria_id and c.hogar_id = new.hogar_id
    ) then
      raise exception 'La categoría seleccionada no pertenece a este hogar.';
    end if;
  end if;

  if new.tarjeta_id is not null then
    if not exists (
      select 1 from public.tarjetas t
      where t.id = new.tarjeta_id and t.hogar_id = new.hogar_id
    ) then
      raise exception 'La tarjeta seleccionada no pertenece a este hogar.';
    end if;
  end if;

  if tg_table_name = 'movimientos' and new.compra_cuota_id is not null then
    if not exists (
      select 1 from public.compras_cuotas cc
      where cc.id = new.compra_cuota_id and cc.hogar_id = new.hogar_id
    ) then
      raise exception 'La compra en cuotas no pertenece a este hogar.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validar_referencias_movimientos on public.movimientos;
create trigger trg_validar_referencias_movimientos
before insert or update on public.movimientos
for each row execute function public.validar_referencias_hogar();

drop trigger if exists trg_validar_referencias_cuotas on public.compras_cuotas;
create trigger trg_validar_referencias_cuotas
before insert or update on public.compras_cuotas
for each row execute function public.validar_referencias_hogar();

drop trigger if exists trg_validar_referencias_habitos on public.habitos_consumo;
create trigger trg_validar_referencias_habitos
before insert or update on public.habitos_consumo
for each row execute function public.validar_referencias_hogar();

-- Upsert seguro de hábitos de consumo aprendidos
create or replace function public.registrar_habito_consumo(
  p_hogar_id uuid,
  p_palabra_clave text,
  p_categoria_id uuid,
  p_tarjeta_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(p_palabra_clave));
begin
  if not public.es_miembro_hogar(p_hogar_id) then
    raise exception 'No tenés permisos sobre este hogar.';
  end if;

  if not exists (
    select 1 from public.categorias c
    where c.id = p_categoria_id and c.hogar_id = p_hogar_id
  ) then
    raise exception 'La categoría seleccionada no pertenece a este hogar.';
  end if;

  if p_tarjeta_id is not null and not exists (
    select 1 from public.tarjetas t
    where t.id = p_tarjeta_id and t.hogar_id = p_hogar_id
  ) then
    raise exception 'La tarjeta seleccionada no pertenece a este hogar.';
  end if;

  if length(v_clean) < 3 then
    return;
  end if;

  insert into public.habitos_consumo (hogar_id, palabra_clave, categoria_id, tarjeta_id, veces_aplicado, updated_at)
  values (p_hogar_id, v_clean, p_categoria_id, p_tarjeta_id, 1, now())
  on conflict (hogar_id, palabra_clave) do update
  set categoria_id = excluded.categoria_id,
      tarjeta_id = excluded.tarjeta_id,
      veces_aplicado = public.habitos_consumo.veces_aplicado + 1,
      updated_at = now();
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.usuarios enable row level security;
alter table public.hogares enable row level security;
alter table public.miembros_hogar enable row level security;
alter table public.invitaciones_hogar enable row level security;
alter table public.categorias enable row level security;
alter table public.tarjetas enable row level security;
alter table public.compras_cuotas enable row level security;
alter table public.movimientos enable row level security;
alter table public.habitos_consumo enable row level security;

-- USUARIOS: ver el propio perfil o el de su pareja en el mismo hogar; editar solo el propio
drop policy if exists "usuarios_select_propio_o_pareja" on public.usuarios;
create policy "usuarios_select_propio_o_pareja"
on public.usuarios for select
to authenticated
using (
  id = auth.uid()
  or exists (
    select 1
    from public.miembros_hogar m1
    join public.miembros_hogar m2 on m1.hogar_id = m2.hogar_id
    where m1.usuario_id = auth.uid()
      and m2.usuario_id = public.usuarios.id
  )
);

drop policy if exists "usuarios_update_propio" on public.usuarios;
create policy "usuarios_update_propio"
on public.usuarios for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- HOGARES: solo miembros del hogar
drop policy if exists "hogares_select_miembros" on public.hogares;
create policy "hogares_select_miembros"
on public.hogares for select
to authenticated
using (public.es_miembro_hogar(id));

drop policy if exists "hogares_update_miembros" on public.hogares;
create policy "hogares_update_miembros"
on public.hogares for update
to authenticated
using (public.es_miembro_hogar(id))
with check (public.es_miembro_hogar(id));

-- MIEMBROS_HOGAR: ver integrantes del hogar; solo admin o salida propia puede desvincular
drop policy if exists "miembros_select_hogar" on public.miembros_hogar;
create policy "miembros_select_hogar"
on public.miembros_hogar for select
to authenticated
using (public.es_miembro_hogar(hogar_id));

drop policy if exists "miembros_delete_admin_o_propio" on public.miembros_hogar;
create policy "miembros_delete_admin_o_propio"
on public.miembros_hogar for delete
to authenticated
using (public.es_admin_hogar(hogar_id) or usuario_id = auth.uid());

-- INVITACIONES_HOGAR: ver miembros del hogar o invitado por email; crear/revocar solo admin
drop policy if exists "invitaciones_select" on public.invitaciones_hogar;
create policy "invitaciones_select"
on public.invitaciones_hogar for select
to authenticated
using (
  public.es_miembro_hogar(hogar_id)
  or lower(email_invitado) = lower(coalesce(auth.jwt() ->> 'email', ''))
);

drop policy if exists "invitaciones_insert_admin" on public.invitaciones_hogar;
create policy "invitaciones_insert_admin"
on public.invitaciones_hogar for insert
to authenticated
with check (
  public.es_admin_hogar(hogar_id)
  and invitado_por = auth.uid()
);

drop policy if exists "invitaciones_update_admin" on public.invitaciones_hogar;
create policy "invitaciones_update_admin"
on public.invitaciones_hogar for update
to authenticated
using (public.es_admin_hogar(hogar_id))
with check (public.es_admin_hogar(hogar_id));

-- CATEGORIAS: acceso por hogar con soft delete
drop policy if exists "categorias_select" on public.categorias;
create policy "categorias_select"
on public.categorias for select
to authenticated
using (public.es_miembro_hogar(hogar_id) and deleted_at is null);

drop policy if exists "categorias_insert" on public.categorias;
create policy "categorias_insert"
on public.categorias for insert
to authenticated
with check (public.es_miembro_hogar(hogar_id));

drop policy if exists "categorias_update" on public.categorias;
create policy "categorias_update"
on public.categorias for update
to authenticated
using (public.es_miembro_hogar(hogar_id))
with check (
  public.es_miembro_hogar(hogar_id)
  and (deleted_at is null or es_sistema = false)
);

-- TARJETAS: acceso por hogar con soft delete
drop policy if exists "tarjetas_select" on public.tarjetas;
create policy "tarjetas_select"
on public.tarjetas for select
to authenticated
using (public.es_miembro_hogar(hogar_id) and deleted_at is null);

drop policy if exists "tarjetas_insert" on public.tarjetas;
create policy "tarjetas_insert"
on public.tarjetas for insert
to authenticated
with check (public.es_miembro_hogar(hogar_id));

drop policy if exists "tarjetas_update" on public.tarjetas;
create policy "tarjetas_update"
on public.tarjetas for update
to authenticated
using (public.es_miembro_hogar(hogar_id))
with check (public.es_miembro_hogar(hogar_id));

-- COMPRAS_CUOTAS: acceso por hogar y creado_por autenticado
drop policy if exists "compras_cuotas_select" on public.compras_cuotas;
create policy "compras_cuotas_select"
on public.compras_cuotas for select
to authenticated
using (public.es_miembro_hogar(hogar_id) and deleted_at is null);

drop policy if exists "compras_cuotas_insert" on public.compras_cuotas;
create policy "compras_cuotas_insert"
on public.compras_cuotas for insert
to authenticated
with check (public.es_miembro_hogar(hogar_id) and creado_por = auth.uid());

drop policy if exists "compras_cuotas_update" on public.compras_cuotas;
create policy "compras_cuotas_update"
on public.compras_cuotas for update
to authenticated
using (public.es_miembro_hogar(hogar_id))
with check (
  public.es_miembro_hogar(hogar_id)
  and (deleted_at is null or creado_por = auth.uid() or public.es_admin_hogar(hogar_id))
);

-- MOVIMIENTOS: lectura de hogar; inserción con creado_por = auth.uid(); soft delete solo autor o admin
drop policy if exists "movimientos_select" on public.movimientos;
create policy "movimientos_select"
on public.movimientos for select
to authenticated
using (public.es_miembro_hogar(hogar_id) and deleted_at is null);

drop policy if exists "movimientos_insert" on public.movimientos;
create policy "movimientos_insert"
on public.movimientos for insert
to authenticated
with check (public.es_miembro_hogar(hogar_id) and creado_por = auth.uid());

drop policy if exists "movimientos_update" on public.movimientos;
create policy "movimientos_update"
on public.movimientos for update
to authenticated
using (public.es_miembro_hogar(hogar_id))
with check (
  public.es_miembro_hogar(hogar_id)
  and (deleted_at is null or creado_por = auth.uid() or public.es_admin_hogar(hogar_id))
);

-- HABITOS_CONSUMO: acceso por hogar
drop policy if exists "habitos_select" on public.habitos_consumo;
create policy "habitos_select"
on public.habitos_consumo for select
to authenticated
using (public.es_miembro_hogar(hogar_id));

drop policy if exists "habitos_insert" on public.habitos_consumo;
create policy "habitos_insert"
on public.habitos_consumo for insert
to authenticated
with check (public.es_miembro_hogar(hogar_id));

drop policy if exists "habitos_update" on public.habitos_consumo;
create policy "habitos_update"
on public.habitos_consumo for update
to authenticated
using (public.es_miembro_hogar(hogar_id))
with check (public.es_miembro_hogar(hogar_id));

drop policy if exists "habitos_delete" on public.habitos_consumo;
create policy "habitos_delete"
on public.habitos_consumo for delete
to authenticated
using (public.es_miembro_hogar(hogar_id));

-- ----------------------------------------------------------------------------
-- 4. PERMISOS DE ESQUEMA, TABLAS Y FUNCIONES (ROLE authenticated)
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.usuarios,
  public.hogares,
  public.miembros_hogar,
  public.invitaciones_hogar,
  public.categorias,
  public.tarjetas,
  public.compras_cuotas,
  public.movimientos,
  public.habitos_consumo
to authenticated;

grant execute on function
  public.es_miembro_hogar(uuid),
  public.es_admin_hogar(uuid),
  public.asegurar_hogar_usuario(),
  public.aceptar_invitacion_hogar(uuid),
  public.registrar_habito_consumo(uuid, text, uuid, uuid)
to authenticated;

