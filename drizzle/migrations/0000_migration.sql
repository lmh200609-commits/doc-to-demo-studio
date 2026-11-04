
-- ========== 课程结构 ==========
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
create table public.units (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  name text not null,
  position int not null default 0
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  name text not null,
  position int not null default 0
);
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null,
  type text not null check (type in ('animation','video','audio','image','script','exercise','experiment','concept')),
  title text not null,
  aliases text[] not null default '{}',
  triggers text[] not null default '{}',
  content text not null default '',
  storage_path text,
  mime_type text,
  created_at timestamptz not null default now()
);
create table public.steps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  label text not null,
  asset_id uuid references public.assets(id) on delete set null,
  position int not null default 0
);
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  text text not null,
  options text[] not null default '{}',
  answer text not null,
  concept_code text,
  position int not null default 0
);
create table public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  phrase text not null,
  intent text not null check (intent in ('WAKE','STOP','OPEN_EXPERIMENT','SHOW_EXERCISE','START_ANSWER','JUDGE','PLAY_ASSET')),
  action text not null default '',
  keywords text[] not null default '{}',
  position int not null default 0
);
create table public.rubrics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null,
  applies_to text not null check (applies_to in ('choice','experiment-order')),
  title text not null,
  description text not null default '',
  score_correct int not null default 100,
  score_wrong int not null default 0,
  pass_threshold int not null default 60,
  feedback_correct text not null default '',
  feedback_wrong text not null default ''
);
create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  lesson_id uuid references public.lessons(id) on delete set null,
  course_name text not null default '',
  lesson_name text not null default '',
  started_at timestamptz not null default now()
);
create table public.answers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  kind text not null check (kind in ('choice','order')),
  asset_title text not null default '',
  student_text text not null default '',
  score int not null,
  comment text not null default '',
  created_at timestamptz not null default now()
);

create index on public.units(course_id);
create index on public.lessons(unit_id);
create index on public.assets(course_id);
create index on public.steps(lesson_id);
create index on public.questions(asset_id);
create index on public.vocabulary(course_id);
create index on public.rubrics(course_id);
create index on public.answers(session_id);
create index on public.class_sessions(owner_id, started_at desc);

-- ========== 权限：每位老师只能访问自己的数据 ==========
do $$
declare t text;
begin
  foreach t in array array['courses','units','lessons','assets','steps','questions','vocabulary','rubrics','class_sessions','answers'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner_all" on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
end $$;

-- ========== 复制课程 ==========
create or replace function public._copy_course(_src uuid, _owner uuid, _name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_c uuid; a record; u record; l record; new_a uuid; new_u uuid; new_l uuid; amap jsonb := '{}'::jsonb;
begin
  insert into courses(owner_id, name, description)
    select _owner, coalesce(_name, name), description from courses where id = _src returning id into new_c;
  for a in select * from assets where course_id = _src loop
    insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, storage_path, mime_type)
      values (_owner, new_c, a.code, a.type, a.title, a.aliases, a.triggers, a.content, a.storage_path, a.mime_type)
      returning id into new_a;
    amap := amap || jsonb_build_object(a.id::text, new_a::text);
    insert into questions(owner_id, asset_id, text, options, answer, concept_code, position)
      select _owner, new_a, text, options, answer, concept_code, position from questions where asset_id = a.id;
  end loop;
  for u in select * from units where course_id = _src loop
    insert into units(owner_id, course_id, name, position) values (_owner, new_c, u.name, u.position) returning id into new_u;
    for l in select * from lessons where unit_id = u.id loop
      insert into lessons(owner_id, unit_id, name, position) values (_owner, new_u, l.name, l.position) returning id into new_l;
      insert into steps(owner_id, lesson_id, label, asset_id, position)
        select _owner, new_l, label, (amap->>asset_id::text)::uuid, position from steps where lesson_id = l.id;
    end loop;
  end loop;
  insert into vocabulary(owner_id, course_id, phrase, intent, action, keywords, position)
    select _owner, new_c, phrase, intent, action, keywords, position from vocabulary where course_id = _src;
  insert into rubrics(owner_id, course_id, code, applies_to, title, description, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong)
    select _owner, new_c, code, applies_to, title, description, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong from rubrics where course_id = _src;
  return new_c;
end $$;
revoke all on function public._copy_course(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.duplicate_course(_src uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare src_name text;
begin
  select name into src_name from courses where id = _src and owner_id = auth.uid();
  if src_name is null then raise exception 'not found'; end if;
  return public._copy_course(_src, auth.uid(), src_name || '（副本）');
end $$;
revoke all on function public.duplicate_course(uuid) from public, anon;
grant execute on function public.duplicate_course(uuid) to authenticated;

-- ========== 示例课程：进口清关 ==========
create or replace function public.seed_demo_course(_owner uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; u uuid; l uuid; a_c1 uuid; a_anim uuid; a_ex uuid; a_exp uuid;
begin
  insert into courses(owner_id, name, description) values (_owner, '跨境电商（示例课程）', '示例：进口清关一课的完整课件、口令和评判标准，可直接上课或修改。') returning id into c;
  insert into units(owner_id, course_id, name, position) values (_owner, c, '第三单元 · 跨境物流与通关', 0) returning id into u;
  insert into lessons(owner_id, unit_id, name, position) values (_owner, u, '第 6 课 · 进口清关', 0) returning id into l;

  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'C-001', 'concept', '概念：清关流程', '{清关流程,什么是清关}', '{解释清关流程,什么是清关}', '清关的四个环节依次为：报关 → 查验 → 征税 → 放行。报关是向海关申报货物信息并提交单证；查验是海关核对货物；征税是缴纳关税；放行是海关准予货物放行。') returning id into a_c1;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'C-002', 'concept', '概念：清关单证', '{单证,清关单证}', '{解释清关单证,有哪些单证}', '清关必备单证包括报关单、商业发票、装箱单、提单等；员工花名册属于企业内部人事资料，不是清关单证。');
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'anim-001', 'animation', '清关流程图动画', '{动画,清关动画,流程图动画,对应的动画}', '{展示动画,播放动画,看下动画}', 'builtin:clearance-flow') returning id into a_anim;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'ex-004', 'exercise', '第 4 套练习题', '{第4套,第4套题,练习题,第4套练习题}', '{调出练习题,调出第4套,出第4套题}', '') returning id into a_ex;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'exp-a9', 'experiment', 'A9 清关模拟实验', '{A9,清关实验,A9实验}', '{打开实验,打开A9,做两个练习}', '报关,查验,征税,放行') returning id into a_exp;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'vid-002', 'video', '海关查验现场视频', '{视频,查验视频}', '{播放视频}', '');

  insert into questions(owner_id, asset_id, text, options, answer, concept_code, position) values
    (_owner, a_ex, '清关流程的正确顺序是？', '{"A. 报关→查验→征税→放行","B. 查验→报关→放行→征税","C. 征税→放行→报关→查验"}', 'A', 'C-001', 0),
    (_owner, a_ex, '报关与清关的关系是？', '{"A. 两者完全相同","B. 报关是清关的一个环节","C. 清关是报关的一个环节"}', 'B', 'C-001', 1),
    (_owner, a_ex, '以下哪项不是清关的必备单证？', '{"A. 报关单","B. 商业发票","C. 员工花名册"}', 'C', 'C-002', 2);

  insert into steps(owner_id, lesson_id, label, asset_id, position) values
    (_owner, l, '概念：清关流程', a_c1, 0),
    (_owner, l, '清关流程图动画', a_anim, 1),
    (_owner, l, '第 4 套练习题', a_ex, 2),
    (_owner, l, 'A9 清关模拟实验', a_exp, 3);

  insert into vocabulary(owner_id, course_id, phrase, intent, action, keywords, position) values
    (_owner, c, '你好，助教', 'WAKE', '唤醒，回应“我在呀”', '{你好助教,助教你好}', 0),
    (_owner, c, '停一下 / 回到待机', 'STOP', '中断并回到待机', '{停,待机,暂停,取消}', 1),
    (_owner, c, '帮我们打开 A9 实验', 'OPEN_EXPERIMENT', '在展示区打开实验模块', '{实验,a9,做两个练习}', 2),
    (_owner, c, '调出第 4 套练习题', 'SHOW_EXERCISE', '展示对应练习题', '{练习,第4套,套题}', 3),
    (_owner, c, '请同学回答 / 开始作答', 'START_ANSWER', '切换到听作答状态', '{作答,回答,请同学}', 4),
    (_owner, c, '评判一下 / 对不对', 'JUDGE', '按评判标准判分并在屏幕输出', '{评判,打分,对不对}', 5),
    (_owner, c, '展示动画 / 解释清关流程 / 播放视频', 'PLAY_ASSET', '按别名匹配课件并展示', '{动画,视频,解释,什么是,单证,流程,展示,播放}', 6);

  insert into rubrics(owner_id, course_id, code, applies_to, title, description, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong) values
    (_owner, c, 'R-CHOICE', 'choice', '选择题评判', '提取学生每题答案的字母，与标准答案比对，并附上对应概念解释。', 100, 0, 60, '回答正确。{explanation}', '回答错误，正确答案是 {answer}。{explanation}'),
    (_owner, c, 'R-ORDER', 'experiment-order', '实验排序评判', '学生点击顺序与实验设定的正确顺序比对。', 100, 0, 60, '操作正确！顺序：{correct}', '顺序有误。你的顺序：{student}；正确答案：{correct}');
  return c;
end $$;
revoke all on function public.seed_demo_course(uuid) from public, anon, authenticated;

create or replace function public.handle_new_teacher()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_demo_course(new.id);
  return new;
end $$;
revoke all on function public.handle_new_teacher() from public, anon, authenticated;

create trigger on_auth_user_created_seed
  after insert on auth.users
  for each row execute function public.handle_new_teacher();

-- ========== 课件文件存储权限（私有，按老师文件夹隔离） ==========
create policy "teacher_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'courseware' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "teacher_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'courseware' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "teacher_files_update" on storage.objects for update to authenticated
  using (bucket_id = 'courseware' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "teacher_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'courseware' and (storage.foldername(name))[1] = auth.uid()::text);
