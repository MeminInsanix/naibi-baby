-- ============================================================================
-- Naibi Baby - Esquema de Base de Datos, Seguridad (RLS) y Storage en Supabase
-- Reemplaza 'guillermonunezramos11@gmail.com' por el correo exacto de Google de la administradora.
-- ============================================================================

-- 1. Tabla de Productos
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  price numeric not null check (price >= 0),
  offer_price numeric check (offer_price is null or offer_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  description text default '',
  badge text default '',
  image text not null,
  created_at timestamptz not null default now()
);

-- 2. Tabla de Avisos (Tienda o TikTok LIVE)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('tienda', 'live')),
  message text not null,
  link_url text default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Tabla de Pedidos (Historial para clientes y admin)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_email text not null,
  items jsonb not null,
  total numeric not null,
  payment_method text not null,
  created_at timestamptz not null default now()
);

-- Habilitar Row Level Security (RLS)
alter table public.products enable row level security;
alter table public.announcements enable row level security;
alter table public.orders enable row level security;

-- Políticas para PRODUCTOS: todos leen, solo el correo admin escribe
create policy "Lectura publica de productos"
  on public.products for select using (true);

create policy "Solo admin modifica productos"
  on public.products for all
  using ((auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com'));

-- Políticas para AVISOS: todos leen, solo el correo admin escribe
create policy "Lectura publica de avisos"
  on public.announcements for select using (true);

create policy "Solo admin modifica avisos"
  on public.announcements for all
  using ((auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com'));

-- Políticas para PEDIDOS: cada usuario ve/crea los suyos; el admin ve todos
create policy "Usuarios ven sus propios pedidos"
  on public.orders for select
  using (auth.uid() = user_id or (auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com'));

create policy "Usuarios autenticados crean sus pedidos"
  on public.orders for insert
  with check (auth.uid() = user_id);

-- 4. Storage para fotos de productos (Bucket público de lectura, subida solo admin)
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "Lectura publica de imagenes"
  on storage.objects for select
  using (bucket_id = 'product-images');

create policy "Solo admin sube imagenes"
  on storage.objects for insert
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() ->> 'email') in ('guillermonunezramos11@gmail.com', 'naibibabyhn@gmail.com')
  );
