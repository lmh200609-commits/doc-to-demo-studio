alter table public.assets add column if not exists require_confirm boolean not null default false;
alter table public.assets add column if not exists misconceptions text not null default '';
alter table public.assets add column if not exists related_codes text[] not null default '{}';
alter table public.assets add column if not exists page_url text;
alter table public.class_sessions add column if not exists ended_at timestamptz;

create table public.session_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  who text not null default '系统',
  kind text not null default 'info',
  text text not null default '',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.session_events to authenticated;
grant all on public.session_events to service_role;
alter table public.session_events enable row level security;
create policy owner_all on public.session_events for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create index session_events_session_idx on public.session_events(session_id, created_at);

create or replace function public._copy_course(_src uuid, _owner uuid, _name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_c uuid; a record; u record; l record; new_a uuid; new_u uuid; new_l uuid; amap jsonb := '{}'::jsonb;
begin
  insert into courses(owner_id, name, description)
    select _owner, coalesce(_name, name), description from courses where id = _src returning id into new_c;
  for a in select * from assets where course_id = _src loop
    insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, storage_path, mime_type, require_confirm, misconceptions, related_codes, page_url)
      values (_owner, new_c, a.code, a.type, a.title, a.aliases, a.triggers, a.content, a.storage_path, a.mime_type, a.require_confirm, a.misconceptions, a.related_codes, a.page_url)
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

create or replace function public.seed_demo_course(_owner uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; u uuid; l uuid; a_c1 uuid; a_anim uuid; a_ex uuid; a_exp uuid;
begin
  insert into courses(owner_id, name, description) values (_owner, '跨境电商（示例课程）', '示例：进口清关一课，内容来自需求包，可直接上课或修改。') returning id into c;
  insert into units(owner_id, course_id, name, position) values (_owner, c, '第三单元 · 跨境物流与通关', 0) returning id into u;
  insert into lessons(owner_id, unit_id, name, position) values (_owner, u, '第 6 课 · 进口清关', 0) returning id into l;

  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, misconceptions, related_codes) values
    (_owner, c, 'C-001', 'concept', '清关流程', '{清关流程,什么是清关}', '{解释清关流程,什么是清关}', '清关的四个环节依次为：报关 → 查验 → 征税 → 放行。报关是向海关申报货物信息并提交单证；查验是海关核对货物；征税是缴纳关税；放行是海关准予货物放行。', '把“报关”等同于“清关”；记错四个环节的先后顺序。', '{anim-001,exp-a9}') returning id into a_c1;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, misconceptions, related_codes) values
    (_owner, c, 'C-002', 'concept', '清关单证', '{单证,清关单证}', '{解释清关单证,有哪些单证}', '清关必备单证包括报关单、商业发票、装箱单、提单等；员工花名册属于企业内部人事资料，不是清关单证。', '把企业内部资料当成清关单证。', '{}');
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, page_url) values
    (_owner, c, 'anim-001', 'animation', '清关流程图动画', '{动画,清关动画,流程图动画,对应的动画}', '{展示动画,播放动画,看下动画,给大家展示一下动画}', '', '/courseware/clearance-flow.html') returning id into a_anim;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content) values
    (_owner, c, 'ex-004', 'exercise', '第 4 套练习题', '{第4套,第4套题,练习题,第4套练习题}', '{调出练习题,调出第4套,出第4套题}', '') returning id into a_ex;
  insert into assets(owner_id, course_id, code, type, title, aliases, triggers, content, page_url, require_confirm) values
    (_owner, c, 'exp-a9', 'experiment', 'A9 清关模拟实验', '{A9,清关实验,A9实验,A9实验页面}', '{打开实验,打开A9,帮我们打开A9,做两个练习}', '报关,查验,征税,放行', '/courseware/a9/index.html', true) returning id into a_exp;

  insert into questions(owner_id, asset_id, text, options, answer, concept_code, position) values
    (_owner, a_ex, '清关流程的正确顺序是？', '{"A. 报关→查验→征税→放行","B. 查验→报关→放行→征税","C. 征税→放行→报关→查验"}', 'A', 'C-001', 0),
    (_owner, a_ex, '报关与清关的关系是？', '{"A. 两者完全相同","B. 报关是清关的一个环节","C. 清关是报关的一个环节"}', 'B', 'C-001', 1),
    (_owner, a_ex, '以下哪项不是清关的必备单证？', '{"A. 报关单","B. 商业发票","C. 员工花名册"}', 'C', 'C-002', 2);

  insert into steps(owner_id, lesson_id, label, asset_id, position) values
    (_owner, l, '讲解：清关流程', a_c1, 0),
    (_owner, l, '清关流程图动画', a_anim, 1),
    (_owner, l, '第 4 套练习题', a_ex, 2),
    (_owner, l, 'A9 清关模拟实验', a_exp, 3);

  insert into vocabulary(owner_id, course_id, phrase, intent, action, keywords, position) values
    (_owner, c, '你好，助教', 'WAKE', '唤醒，回应“我在呀”', '{你好助教,助教你好}', 0),
    (_owner, c, '停一下', 'STOP', '立即停止并回到待机', '{停一下,停,待机,暂停,取消}', 1),
    (_owner, c, '确定 / 好的', 'CONFIRM', '确认执行需要确认的环节', '{确定,确认,好的,可以}', 2),
    (_owner, c, '下一个', 'NEXT', '进入下一个教学环节', '{下一个,下一步,下一环节}', 3),
    (_owner, c, '上一个', 'PREV', '回到上一个教学环节', '{上一个,上一步,返回上一}', 4),
    (_owner, c, '再放一遍', 'REPEAT', '重新展示当前环节', '{再放一遍,重播,再来一遍,重新播放}', 5),
    (_owner, c, '请同学回答', 'START_ANSWER', '开始听学生作答', '{作答,回答,请同学}', 6),
    (_owner, c, '作答结束 / 评判一下', 'JUDGE', '按评判标准判分并在屏幕输出', '{作答结束,评判,打分,对不对}', 7),
    (_owner, c, '帮我们打开 A9 实验', 'OPEN_EXPERIMENT', '打开实验', '{实验,做两个练习}', 8),
    (_owner, c, '调出第 4 套练习题', 'SHOW_EXERCISE', '展示练习题', '{练习,套题}', 9),
    (_owner, c, '展示动画 / 解释概念', 'PLAY_ASSET', '按名称展示课件', '{动画,视频,音频,图片,解释,什么是,展示,播放}', 10);

  insert into rubrics(owner_id, course_id, code, applies_to, title, description, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong) values
    (_owner, c, 'R-CHOICE', 'choice', '选择题评判', '提取学生每题答案的字母，与标准答案比对，命中概念解释。', 100, 0, 60, '回答正确！{explanation}', '回答错误。正确答案是 {answer}。{explanation}'),
    (_owner, c, 'R-ORDER', 'experiment-order', '实验排序评判', '学生点击顺序与正确顺序比对。', 100, 0, 60, '操作正确！顺序：{correct}', '顺序有误。你的顺序：{student}；正确答案：{correct}');
  return c;
end $$;
revoke all on function public.seed_demo_course(uuid) from public, anon, authenticated;