begin;
set local search_path=bank;
alter table tasks drop constraint if exists tasks_status_check;
alter table tasks add constraint tasks_status_check check(status in ('draft','published','archived','trash'));
create table if not exists revisions(
 task integer references tasks not null,
 version integer not null,
 status text not null,
 data jsonb not null,
 updated timestamptz not null,
 primary key(task,version)
);
create or replace function bank.keep_revision() returns trigger
language plpgsql set search_path=bank as $$
begin
 insert into revisions(task,version,status,data,updated)
 values(old.id,old.version,old.status,old.data,old.updated);
 return new;
end $$;
create or replace trigger keep_revision before update on tasks
for each row execute function bank.keep_revision();

-- Копии используют один неизменяемый объект с разными ID вложений.
alter table files drop constraint if exists files_key_key;
alter table files add column if not exists hidden boolean not null default false;
create index if not exists file_keys on files(key);
create index if not exists source_url on tasks(md5(data->>'link')) where data->>'link'<>'';
create index if not exists recent on tasks(updated desc,id desc);
create or replace function bank.words(doc jsonb) returns tsvector
language sql immutable parallel safe as $$
 select to_tsvector('russian',translate(coalesce(doc->>'body','')||' '||coalesce(doc->>'source','')||' '||coalesce(doc->>'tags',''),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе'))
$$;
create index if not exists word_search on tasks using gin(bank.words(data));
create index if not exists public_order on tasks(prototype,(data->>'difficulty'),id) where status='published';
commit;

