create table if not exists users (
  id serial primary key,
  role text not null check (role in ('student', 'driver')),
  name text not null,
  email text not null unique,
  phone text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists drivers (
  user_id int primary key references users(id) on delete cascade,
  plate text not null default '',
  vehicle text not null default 'Keke',
  bank_code text,
  bank_name text,
  account_number text,
  account_name text,
  recipient_code text,
  online boolean not null default false,
  cancels int not null default 0
);

create table if not exists rides (
  id serial primary key,
  student_id int not null references users(id),
  driver_id int references users(id),
  pickup text not null,
  dropoff text not null,
  pickup_time text not null,
  fare int not null,
  service_charge int not null,
  total int not null,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','requested','accepted','arrived','in_progress','completed','cancelled')),
  payment_ref text unique,
  paid_at timestamptz,
  refund_status text,
  backup_notice text,
  rating int check (rating between 1 and 5),
  feedback text,
  cancelled_by text,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  completed_at timestamptz
);
create index if not exists rides_status_idx on rides(status);
create index if not exists rides_student_idx on rides(student_id);
create index if not exists rides_driver_idx on rides(driver_id);

create table if not exists ride_declines (
  ride_id int not null references rides(id) on delete cascade,
  driver_id int not null references users(id) on delete cascade,
  primary key (ride_id, driver_id)
);

create table if not exists ledger (
  id serial primary key,
  driver_id int not null references users(id),
  ride_id int references rides(id),
  kind text not null check (kind in ('earning','withdrawal','withdrawal_reversal')),
  amount int not null,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists ledger_one_earning_per_ride on ledger(ride_id) where kind = 'earning';
create index if not exists ledger_driver_idx on ledger(driver_id);

create table if not exists withdrawals (
  id serial primary key,
  driver_id int not null references users(id),
  amount int not null,
  reference text not null unique,
  status text not null default 'pending' check (status in ('pending','success','failed','reversed')),
  error text,
  created_at timestamptz not null default now()
);
