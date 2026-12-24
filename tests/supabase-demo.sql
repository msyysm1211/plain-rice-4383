-- 仅用于全新的独立 Supabase 测试项目。遇到同名表时事务失败，不覆盖已有表。
begin;
create table public.todos (id integer primary key, title text not null);
create table public.countries (id integer primary key, name text not null);
insert into public.todos values (1, 'EFC integration check');
insert into public.countries values (1, 'Demo');
alter table public.todos enable row level security;
alter table public.countries enable row level security;
revoke all on public.todos, public.countries from public, anon, authenticated;
grant select on public.todos, public.countries to anon;
create policy demo_todo_read on public.todos for select to anon using (id = 1);
create policy demo_country_read on public.countries for select to anon using (id = 1);
notify pgrst, 'reload schema';
commit;
