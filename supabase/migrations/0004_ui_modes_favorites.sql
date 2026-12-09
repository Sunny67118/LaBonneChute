-- Refonte UI : espace unique Vendre / Acheter.
-- last_mode = simple préférence d'interface (les droits restent can_sell / can_buy).
alter table users add column if not exists last_mode text check (last_mode in ('sell', 'buy'));

-- Favoris acheteur (mode Acheter → Favoris).
create table if not exists favorites (
  organization_id uuid not null references organizations(id) on delete cascade,
  lot_id uuid not null references lots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (organization_id, lot_id)
);
create index if not exists favorites_lot_idx on favorites(lot_id);
alter table favorites enable row level security;

-- Notifications : rattachement à un mode pour le filtre Vendre / Acheter / Système.
alter table notifications add column if not exists scope text not null default 'system' check (scope in ('sell', 'buy', 'system'));
update notifications set scope = case
  when kind in ('lot.sold', 'payment.released', 'lot.expiring', 'lot.expired', 'tx.delivered', 'tx.pickup') or link like '/ventes%' or link like '/lots%' or link like '/app/vendre%' then 'sell'
  when kind in ('alert.match', 'tx.paid', 'alert.digest') or link like '/achats%' or link like '/catalogue%' or link like '/app/acheter%' then 'buy'
  else 'system' end;
