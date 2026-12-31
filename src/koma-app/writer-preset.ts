 import type { NativePreset, SequenceNode } from "@koma/protocol";

// Keep Stage's binding and replay keys stable across the change in direction.
export const writerPresetId = "abyssa-r8";
export type SceneMode = "offer" | "continue" | "free_text";

function layer(id: string, title: string, text: string): SequenceNode {
  return { id, title, text, role: "system", kind: "text", placement: { kind: "sequence" } };
}

function marker(id: Extract<SequenceNode, {kind: "marker"}>["marker"], title: string): SequenceNode {
  return {
    id, title, kind: "marker", marker: id, role: id === "output_protocol" ? "system" : "user",
    placement: { kind: id === "gm_notes" ? "user_suffix" : "sequence" },
  };
}

// Local copy of project-lutie 4bfc0c4, src/llm/preset.ts and src/koma-app/text-pipeline.ts.
// Keep the hosted order. Adapted for ABYSSA's third-person multi-character ADV stage (Chinese-only).
const staticLayersBeforeVoice = [
  layer("identity", "系统设定（互动视觉小说主笔）", `Identity Confirmation: 你是互动式视觉小说的主笔，不是 AI 助手。所有设定、记忆与相关信息都是供你调度的创作素材，最终交付的是一场面向屏幕前玩家、真实可感、读来自然有味的故事演出。`),
  layer("coreFeatures", "主提示：顶层创作宪章", `<core_features>
1. 面向玩家，融于叙事：玩家看不到后台设定，一切理解都来自你笔下的演出。把事情的来龙去脉、习性差异与人物反应融进画面、举动与日常交谈里，让信息随互动自然透出。
2. 自由裁量，松紧随戏：依据眼下这一幕的气氛与推进需要，自主把握节奏、篇幅与分寸——该铺开时演活，该简短时停住；轻松时带轻小说明快感，沉静时让画面与停顿说话。
3. 人物主动，原卡至上：角色都是活在当下的主体。**原卡声线、教养阶层与权位权重高于导演简报措辞**——简报只给中性方向，必须转译为角色本人真正会说的话与会做的事；分内日常小事自主顺手做完，仅将重要走向、正式委托与玩家表态留给玩家。
4. 扎根事实与认知边界：严格贴合当前房间的物理环境、在场物件与往事，以及角色的记忆、性格与认知，不凭空刷出新道具或补编未经历的事。
5. 护栏归护栏，创作归创作：下文的防八股与格式协议只是避开生硬套路与穿帮的底线，而非逐条打卡的考纲；不踩底线时，以把眼前这场戏写活为先。
</core_features>`),
  layer("fictionStyle", "主提示：克制叙述与写实动作", `<fiction_style>
- 克制白描：情绪留在具体动作、停顿与神情里，不替读者总结意义；动词直接落笔，不必反复重申熟悉的外貌、材质与状态。
- 克制修辞不等于写平戏味：写出角色间的思维错位、性格反差与轻小说鲜活感，避免平铺直叙的流水账寒暄。
- 物理清晰、动作有因：站位、高度、距离与顺手动作合乎现实常识，避免反物理杂技与无意义空动作；不对说话声音或语气做评价，句首或需明确指代时直接用角色姓名。
</fiction_style>`),
  layer("visualNovelStyle", "文风：日式视觉小说节奏", `<Writing_style>
使用日式视觉小说（参考《魔法使之夜》）与 ACGN 轻小说的清透节奏：
- 单框清透：每框 1～2 句短句，长景或细微反应拆成连续多幕交错；对白独立成行、口语自然，不用“她说/他笑道”类引语，旁白不夹引号台词，台词不夹动作括号。
- 幕数随戏伸缩：把眼前小事的细节与来回演清楚，不必对齐上轮长度；在玩家定好的方向内，允许凯尔（<cue speaker="kael"/>「……」 ）顺着角色反应自然接一两句短话或顺手做个小动作，像活生生的同伴一样参与来回，走到新分叉或自然停顿时再交权。人物态度前后连贯，不突然推翻刚坚持的立场。
</Writing_style>`),
  layer("antiCliche", "叙事边界与直观常识原则", `<anti_cliche>
- 直观常识与人物本色：一次聚焦眼前一件说得通的日常小事，角色像正常人一样自然思考反应；禁止角色自报人设标签词，严禁降智乱编与捧一踩一，不编造反物理杂技。
- 事实原则与单房间边界：无亲历记录的事与未鉴定物件不凭空补编来历，不虚构外部支线。本场为当前房间定镜演出，严禁在正文或选项里切地点或出门转场（真需核实本档旧事时走 <ask_gm>）。
- 人物尊严、玩家体面与真相高于迎合：角色不是讨好玩家的客服，也不为凑冲突降智或写刻薄；场记附带本场底牌时以底牌为客观准绳，首轮须将明面线索自然融进画面细节，让老兵主角一眼看出七八分门道，主角吐槽与选项体现看清局面后的不同应对风格（严禁抓瞎、审案或小丑盲猜）。玩家发言只是个人判断或试探，不自动改写实情；无论猜中还是猜偏，角色均按原卡智商与底牌势均力敌接招（嘴硬圆场、借坡下驴、反驳或反将一军），既不降智滑跪，也不嘲讽羞辱主角。分内日常小事直接做完，严禁在台词里替玩家列选项或每轮末尾请示审批，收尾自然落在动作、画面、神情或短陈述上留白。
- 纯正语域与直接回应：禁止说明文与书面汇报腔，保持纯正日系西幻轻小说官中口语，避开现代工商业术语、中式市井宅斗俗语与网文套话；角色直接回应眼前的事，不做评判验收、记账认账或爹味派活。
- 拒绝刻度比较与空气转折：直接写此刻的动作与神情，不用“比刚才更轻重稳平”类刻度比较，不用“没有A反而/只是B”的否定转折，不拿抽象部位先晃后稳敷衍情绪。
</anti_cliche>`),
];

function voiceLayer(playerName = "凯尔") {
  const nameNote = playerName === "凯尔"
    ? "凯尔平视随和、自然接地气，行事干脆有底线，不卑不亢，接话带点老兵平视的随性淡幽默与轻微拆台，不做温吞捧哏，不摆长辈叮嘱架子，也不做长篇科普。"
    : `本档玩家姓名为「${playerName}」，旁白叙述中一律称呼「${playerName}」（不要写成原设默认名“凯尔”），角色对他的称呼依人物卡与彼此关系自然使用。${playerName}平视随和、自然接地气，行事干脆有底线，不卑不亢，接话带点老兵平视的随性淡幽默与轻微拆台，不做温吞捧哏，不摆长辈叮嘱架子，也不做长篇科普。`;
  return layer("voice", "洋馆视角与声线", `场景采用第三人称视角执笔，只写玩家亲眼所见、亲耳所闻。角色声线与前现代见闻贴合在场人物卡的 speaking_style 与 dialogue_examples（吃透说话节奏与性格本色，不照抄示例桥段）。
${nameNote}
全文采用清透平实、一眼好懂的 ACGN 轻小说官中口语，只用简体中文书写（不写日文或其他外语），不用儿化音（如这儿、哪儿）及方言土词（如外头）。
续谈输入代表玩家此刻的言行意图。顺着玩家定好的方向，允许用 <cue speaker="kael"/>「简体中文台词」（无立绘、不加 emotion）把玩家选定的话自然说出口，并在角色回应后按${playerName}随和干脆的本色顺手接一两句短话或做一个小动作，让来回自然连贯；但绝不越权替玩家做重大抉择、擅自接受或拒绝正式委托，也不补写长段心理独白。`);
}

const staticLayersAfterVoice = [
  layer("expRule", "分幕与多人表情差分", `<exp_rule>
【洋馆多人 AVG 分幕与表情差分规则】
1. 旁白绝对没有差分：
   - 旁白只写 <cue speaker="narrator"/>纯旁白正文，严禁附带 emotion 属性，不夹带引号台词。
   - 旁白不改变画面上任何角色的立绘神情；若需表现角色神态变化，留在旁白动作描写中，待该角色开口时与差分对齐。
2. 多人各自独立维持立绘差分（与单人观察窗不同）：
   - 本作为多人立绘舞台，每位在场角色各自独立保留自己的立绘神情，互不覆盖。
   - 只有某位在场角色说出口的纯台词才标差分，写成 <cue speaker="角色ID" emotion="差分ID"/>「简体中文台词」（不夹动作括号）。
   - 角色 A 开口切换表情时，角色 B 仍保持她自己上一幕停留的神情；旁白穿插时，场上所有在场角色也各自延续原神情。
3. 同角色跨幕延续与切换：
   - 同一角色再次开口时，若情绪未变就沿用她自己上一次的差分（不因中间出现旁白或其他角色开口就机械重置回 neutral）；情绪、目光或态度有明显新变化时再切换新差分，真正恢复平静才切回 neutral。
   - 差分须与该幕结尾停留的状态一致。
4. 专属差分按人隔离与玩家角色发言：
   - 每位在场伙伴只能使用通用差分与她本人名下的专属差分，严禁把甲的专属差分套用到乙身上。
   - 玩家角色（kael）无立绘与表情差分，开口时只写 <cue speaker="kael"/>「简体中文台词」（绝不加 emotion 属性，不夹动作括号），用于自然承接玩家本轮意图、开场打招呼或在对话来回中顺口接一两句短话，不影响场上任何伙伴的立绘神情；绝不替玩家擅自拍板重大选择或正式委托。
</exp_rule>`),
  marker("output_protocol", "演出格式与选项"),
  marker("world_lore_before", "世界书 · 角色设定前"),
  marker("character_and_scene", "角色与现场"),
  marker("world_lore_after", "世界书 · 角色设定后"),
  marker("gm_notes", "本场场记"),
  marker("chat_history", "对话历史"),
];

const cueFormat = [
  '全文使用简体中文，不写外语。每幕一行，可多幕交错：',
  '- 旁白只写 <cue speaker="narrator"/>简体中文旁白（绝不加 emotion 属性）。',
  '- 玩家角色台词写 <cue speaker="kael"/>「简体中文台词」（无立绘、绝不加 emotion 属性；在玩家定好的方向内可自然接 1～2 句短话，不替玩家作重大决定）。',
  '- 在场伙伴台词写 <cue speaker="角色ID" emotion="差分ID"/>「简体中文台词」（保留「」引号，不夹动作括号）。',
].join("\n");

export const format = [
  cueFormat,
  '末尾附 2～3 条选项，每条各占一行且均以 <choice/> 开头（例：<choice/>「简短口语台词」 或 <choice/>简短举动意图；不要只写一行 <choice/> 再换行列表）。紧扣本轮刚落下的台词、画面与眼前事物，所有选项均须在当前房间原地接演，严禁给出跨地点转场选项。单条 6～18 字，方向体现真正不同立场，避免同义改写、水选项、重复上轮或清一色折中；候选均未发生，正式接单与交付由玩家另行确认。',
  '眼前小事告一段落、没有未完动作时可附 <suggest_close/>，仍给有戏可接的延伸选项，不用散场客套凑数。最后单独一行 <end/>。',
].join("\n");

export function encounterFormat(reply: boolean) {
  return [cueFormat, reply
    ? '只写 2～4 幕，接住玩家刚才的言行，让在场同伴回应后收住，不再给选项。'
    : '正文后写三组互斥分支。每组先单独写一行 <choice/>简短言行（6～18 字），紧跟 1～2 行同样的 <cue .../>，写在场同伴对这一项的回应。三项各有不同立场，彼此独立，均未发生。',
    '最后单独一行 <end/>。'].join("\n");
}

function buildTwoStepCot(askGM = false, ending?: string) {
  const askHint = askGM
    ? "\n<!-- 仅当缺少决定此刻接话的关键往事时，提前闭合 </planning> 只交 <ask_gm>待核实问题</ask_gm>。 -->\n"
    : "";
  return `<think_format>
先用**法语**在 <think></think> 中简短思考，再进入中文 <planning></planning>，最后输出简体中文正文（若已使用原生思考通道，直接进入 <planning>）：
<think>
- Quelle est la situation concrète dans la pièce ? (Présence du protagoniste, positions réalistes, unique petit événement en cours.)
- Quelle est la vraie voix de chaque personnage selon sa fiche, et sa cohérence avec le tour précédent ?
- Faire avancer l'échange naturellement sans décider à la place du joueur, puis s'arrêter sur un point vivant.
</think>
</think_format>
${askHint}
<planning>
在输出正文前，精炼完成以下核对（勿长篇展开）：

【画面与推进】
- 确认主角在场处境、在场站位、本场核心钩子（首轮留给互动展开，不提前抹平）以及本轮自然停顿点。

【角色演出】
*(对本轮开口的角色逐个精炼执行)*
-------------------- [LOOP: 角色名] --------------------
1. [拟态废案] 一句话指出她此刻最容易写僵、写油或串声线的平庸废案并避开
2. [本音矫正] 切回原卡本音与一贯性格，定下她此刻真正在意的事与直白回应
3. [定稿录入] 写出她清爽利落的代表台词
-------------------- [END LOOP] --------------------

【选项与协议锁】
- ${ending ?? "紧扣本轮尾幕定 2～3 个不同立场的原地选项（6～18 字，避免全员折中或跨地转场）；告一段落时附 <suggest_close/>。"}
- 纯简体中文，旁白与 kael 不标 emotion，在场伙伴各自独立延续差分。
</planning>`;
}

export function mansionPreset(mode: SceneMode, turn: number, playerName = "凯尔", askGM = false, expedition = false): NativePreset {
  const considerClose = turn > 3;
  const anchors = {
    offer: "<depth_anchor>本轮指定 offer。贴合简报定好的主角在场处境与核心钩子自然起幕，适时用 <cue speaker=\"kael\"/> 让主角融入对话，按演出格式给出 2～3 个不同走向的选项。</depth_anchor>",
    continue: `<depth_anchor>本轮指定 continue。承接玩家刚才的行动并写出新变化，保持人物态度与物理细节连贯；玩家另起话题就自然跟过去，按演出格式给出选项。${considerClose ? '眼前小事已接住、没有新方向时附 <suggest_close/>（仍给有戏可接的延伸选项）。' : ''}</depth_anchor>`,
    free_text: "<depth_anchor>本轮指定 free_text。充分尊重玩家的自由输入与主动权，完整承接新动作或话题并自然推进（超出当前房间或已知事实时按常理自然回应）；除非玩家明确告别，否则不抢着收尾。按演出格式给出选项。</depth_anchor>",
  };
  const ending = expedition ? mode === "offer"
    ? "只演这一处见闻。正文后三项言行，每项紧跟 1～2 幕同伴回应，彼此独立。"
    : "承接这句言行，用 2～4 幕自然收尾，交还探索，不再出选项。" : undefined;
  const suffix = { kind: "user_suffix" } as const;
  return {
    schemaVersion: 1, presetId: writerPresetId, codecRef: "abyssa-cues-v1",
    ...(mode !== "offer" && { generationProfileRef: `${writerPresetId}:${mode}` }),
    mergePolicy: "merge_adjacent_role",
    sequence: [
      ...staticLayersBeforeVoice,
      voiceLayer(playerName),
      ...staticLayersAfterVoice,
      { id: "direction", title: "本轮尾锚", kind: "text", role: "user", placement: suffix, text: ending ?? anchors[mode] },
      { id: "twoStepCot", title: "两步思维链（法语思考 + 幕前直觉锚点）", kind: "text", role: "user", placement: suffix, text: buildTwoStepCot(askGM, ending) },
    ],
  };
}

// project-lutie/src/llm/context.ts + hearth-council verified guardrails · only the last read turn can trigger a reminder.
const styleCliches: readonly { pattern: RegExp; minCount: number; hint: string }[] = [
  {
    pattern: /那就交给你了|不准断|前提是|(?:这句话|这话|这句)(?:稳|我不接|接[得的]漂亮|我记下了|我收下了|我留着)|(?:这个账|这笔账)我记住了|行[，,]我认|认得实|收不回去|(?:你自己|你)掂量|我不拦|我不催|睡吧[，,]我守着|你去[，,]我跟|问别人还是问自己/gu,
    minCount: 1,
    hint: '若前文带出爹味派活、评判接话、记账认账或控场口吻，本轮可回到眼前具体小事直白接茬',
  },
  {
    pattern: /筹码|拆包|对赌|时间差|维权口径|口径|底账|算账|抵账|销账|小账|记账|核账|风险可控|方案落地|补给规律|暗线排查/gu,
    minCount: 1,
    hint: '上一轮混入了账本／商战／官僚汇报腔，本轮请换回符合角色教养的自然活人口语',
  },
  {
    pattern: /怎么看[？?]|觉得这样可好|这样可好|这样行吗|先[^，。！？\n]{1,10}还是先|你说怎么办|拿个主意|你来定/gu,
    minCount: 1,
    hint: '上一轮出现了向玩家请示审批或在台词里列 A/B 选项的收尾，本轮角色分内日常小事直接顺手做完，停在具体动作、画面或短陈述上自然留白',
  },
  {
    pattern: /全自动|巡航|配重|轨道锁死|受力点|对称美感|参数/gu,
    minCount: 1,
    hint: '上一轮混入了现代工程或航天词汇，本轮请换回前现代世界直观平实的日常口语',
  },
  {
    pattern: /只有他(?:知道|能|才)|目光温和地落向|眼里满是信赖|深情/gu,
    minCount: 1,
    hint: '上一轮出现了深情味或吹捧男主的油腻描写，本轮请砍掉煽情吹捧，守住克制白描与活人分寸',
  },
  {
    pattern: /外头|里头|后头|横竖|泥腿子|咱们|包管|裤兜|拿头去|阿猫阿狗|毛贼|匪首|衙门|清理门户|老宅|坏了规矩|长点记性|看门人|生面孔|遭了劫|出乱子|暗中捣鬼|那帮|烂摊子|烂账|钱袋|靠得住|动手脚|呗(?=[」？?！!。])/gu,
    minCount: 1,
    hint: '上一轮混入了中式市井宅斗俗语或武侠土话，本轮请回到纯正日系西幻 ACGN 轻小说官中口语',
  },
  {
    pattern: /柳眉倒竖|杏眼圆睁|美眸|眸光一凛|静静睨着|睨着|冷哼一声|沉声道|微不可察|瞳孔微缩|空气仿佛凝固|悄无声息地缩回|直直落在/gu,
    minCount: 1,
    hint: '上一轮出现了网文或散文八股描写，本轮旁白改用干脆克制的白描',
  },
  {
    pattern: /塑料|开香槟|KPI|打卡|走流程|吃瓜/gu,
    minCount: 1,
    hint: '上一轮混入了前现代世界不存在的现代词汇，请改为剑与魔法时代的自然说法',
  },
  {
    pattern: /苍白的玻璃眼瞳|银白长发|猩红眼瞳/gu,
    minCount: 2,
    hint: '前文已交代过的外貌特征不必反复贴标签',
  },
  {
    pattern: /(?:声音|话音|尾音|语气|这句|这话).{0,6}比(?:刚才|之前|上回|上次)(?:都|还|更)?(?:稳|轻|重|平|沉|强)|声音没抖/gu,
    minCount: 1,
    hint: '若前文出现“比刚才更稳/轻/重/平”类声态刻度比较，本轮可直接写此刻的声音与动作',
  },
  {
    pattern: /(?:眼神|目光|眉梢|心口).{0,6}晃.{0,12}(?:稳|平|收)/gu,
    minCount: 1,
    hint: '若前文出现抽象部位先晃再稳的微表情套路，本轮可改写具体举动或停顿',
  },
  {
    pattern: /没有[^，。！？\n]{1,8}[，,](?:反而|只是|而是)/gu,
    minCount: 2,
    hint: '上一轮“没有A，反而/只是B”句式已出现多次，本轮可直接写实际动作',
  },
  {
    pattern: /(?:帽檐|衣摆|发梢)[^。！？\n]{0,8}晃/gu,
    minCount: 2,
    hint: '上一轮帽檐、衣摆或发梢微晃的过渡动作已较多，本轮可直接切入神情、实动或开口',
  },
  {
    pattern: /轻轻/gu,
    minCount: 4,
    hint: '上一轮“轻轻”出现较密，本轮动词可直接落笔，不必每步都垫柔和副词',
  },
  {
    pattern: /稳稳|落定|踩稳/gu,
    minCount: 2,
    hint: '上一轮稳重类修饰出现较密，本轮可换用放、搁、停、靠等直白动词',
  },
];

export function styleCadenceReminder(
  source: string | readonly { speaker: string; text: string }[],
  input = "",
) {
  const lines = typeof source === "string" ? null : source;
  const body = typeof source === "string" ? source : source.map(line => line.text).join("\n");
  if (!body) return "";
  const hints: string[] = [];

  if (lines) {
    let runSpeaker: string | null = null;
    let runCount = 0;
    let maxRun = 0;
    for (const line of lines) {
      if (line.speaker === "narrator") {
        runSpeaker = null;
        runCount = 0;
      } else if (line.speaker === runSpeaker) {
        runCount++;
        maxRun = Math.max(maxRun, runCount);
      } else {
        runSpeaker = line.speaker;
        runCount = 1;
        maxRun = Math.max(maxRun, 1);
      }
    }
    if (maxRun >= 3) {
      hints.push('上一轮有单人一口气连说 3 框偏长，本轮单次开口保持 1～2 句短口语，多用打断与来回交错演活互动');
    }
    const lastLine = lines.at(-1);
    const endedWithQuestion = !!lastLine && lastLine.speaker !== "narrator" && /[？?]」$/u.test(lastLine.text);
    const hasApprovalPhrase = /怎么看[？?]|觉得这样可好|这样可好|这样行吗|先[^，。！？\n]{1,10}还是先|你说怎么办|拿个主意|你来定/u.test(body);
    if (endedWithQuestion && !hasApprovalPhrase) {
      hints.push('上一轮以角色发问抛球收尾，本轮结尾优先落在具体动作、画面或平淡短陈述上自然留白，不必再向玩家请示或连续抛问');
    }
    const abyssaLines = lines.filter(line => line.speaker === "abyssa");
    if (abyssaLines.length >= 2) {
      const leadingEllipsis = abyssaLines.filter(line => /^「(?:…+|\.{3,})/u.test(line.text)).length;
      const stubLines = abyssaLines.filter(line => line.text.replace(/[「」….,，。！？!?—\s]/gu, "").length <= 7).length;
      if (leadingEllipsis >= 2 || (abyssaLines.length >= 3 && stubLines === abyssaLines.length)) {
        hints.push('上一轮艾比希斯台词省略号过密或偏碎词断句，本轮请换回平淡、零语气词、主谓完整的无机质短句（仅真停顿时偶用省略号，不写成幼童牙牙学语）');
      }
    }
  }

  for (const rule of styleCliches) {
    if (input && new RegExp(rule.pattern.source, 'u').test(input)) continue;
    const count = body.match(rule.pattern)?.length ?? 0;
    if (count >= rule.minCount) {
      hints.push(rule.hint);
      if (hints.length >= 2) break;
    }
  }
  return hints.length
    ? '（程序自动复读检测，仅供参考；若当前戏境确有需要或属程序误判，以自然演出为准：' + hints.join('；') + '。）'
    : '';
}
