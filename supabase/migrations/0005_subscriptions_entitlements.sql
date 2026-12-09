-- Complément n°2 / chantier C : abonnements, droits et commissions (source unique de vérité).

-- Organisation : descente de formule programmée, période en cours, période de grâce, essai consommé.
alter table organizations add column if not exists pending_plan text check (pending_plan in ('essentiel', 'volume', 'connecte'));
alter table organizations add column if not exists pending_plan_effective_at timestamptz;
alter table organizations add column if not exists current_period_end timestamptz;
alter table organizations add column if not exists grace_until timestamptz;
alter table organizations add column if not exists trial_used boolean not null default false;
-- Incrémenté à chaque changement de droits : permet aux onglets ouverts de se rafraîchir.
alter table organizations add column if not exists entitlements_version integer not null default 0;
update organizations set trial_used = true where subscription_status in ('trialing', 'active', 'past_due', 'canceled') and plan <> 'essentiel';

-- Transaction : conditions figées à la commande (snapshot).
alter table transactions add column if not exists commission_rate_bps integer;
alter table transactions add column if not exists buyer_fee_bps integer;
alter table transactions add column if not exists plan_at_purchase text;
alter table transactions add column if not exists entitlements_snapshot jsonb;
update transactions set
  commission_rate_bps = coalesce(commission_rate_bps, case when lot_price_cents > 0 then round(seller_commission_cents * 10000.0 / lot_price_cents)::int else 0 end),
  buyer_fee_bps = coalesce(buyer_fee_bps, case when lot_price_cents > 0 then round(buyer_fee_cents * 10000.0 / lot_price_cents)::int else 0 end),
  plan_at_purchase = coalesce(plan_at_purchase, seller_plan);

-- Webhooks entrants traités (idempotence : un événement rejoué n'a qu'un seul effet).
create table if not exists processed_webhook_events (
  id text primary key,
  provider text not null default 'stripe',
  type text not null,
  processed_at timestamptz not null default now()
);
alter table processed_webhook_events enable row level security;

-- Dernier mode d'ajout utilisé dans « Déclarer des chutes » (préférence par utilisateur).
alter table users add column if not exists last_entry_mode text check (last_entry_mode in ('photo', 'excel', 'api'));
