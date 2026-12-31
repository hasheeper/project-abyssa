export const chapterStances = {
  guard: "先守好家。哨所的人，别让他们摸到门口。",
  report: "把弩和放行条送回王都。让他们自己认认章。",
  track: "先别惊动哨所。诺玛，帮我找找扛匣子的人。",
};

export const chapterTitles = {
  rescue: "退潮前的栈道", briefing: "门缝里的灰", council: "桌角的碎铁", seal: "第一枚原初晶石", epilogue: "幽蓝藏书室",
};

const say = (speaker: string, text: string) => ({speaker, text: speaker === "narrator" ? text : "「" + text + "」"});

// Retain the same line numbers in the field and at-home variants for replay.
export function chapterLines(beat: keyof typeof chapterTitles, survivors: readonly string[]) {
  const norma = survivors.includes("norma"), knight = survivors.includes("eustice");
  switch (beat) {
    case "rescue": return [
      say("narrator", norma
        ? "最后一个弩手往礁缝里退。潮水刚露出一线石脊，一只靴子已经踩住了他的弩弦。"
        : "最后一个弩手丢下了弩。潮水刚退，栈道下的礁缝里露出几只倒扣的竹篓。"),
      norma ? say("norma", "看什么？我来的时候，这条路还在水底下呢。")
        : say("narrator", "队伍拆掉横在栈道下的绊索，给躲在礁缝里的人让出一条路。"),
      say("narrator", "一个采潮人把孩子托上石阶，又折回去捞他的篓子。临走，他在木柱上敲了两下。往后这片海滩有生人来，崖上会先知道。"),
      norma ? say("norma", "喏，白挣一双眼睛。BOSS，闪光粉的钱得另报啊。")
        : say("narrator", "回馆后，诺玛摊开海图，照着采潮人留下的记号，圈出了能递消息的几户人家。"),
      say("narrator", knight && norma
        ? "木箱盖翻了个面。第三哨所的换防放行戳还在，箱里一排精钢弩，锻造印全磨平了。"
        : "带回洋馆的箱盖内侧还留着第三哨所的换防放行戳。一排精钢弩，锻造印全磨平了。"),
      say("eustice", knight && norma
        ? "看弩臂下的销子。撤编军的制式。连换防的时辰都挑准了……把箱盖一起带走。"
        : "给我看看。……弩臂下的销子还在，这是撤编军的制式。放行戳也留好。"),
      say("narrator", "口供只剩末尾几句。老主顾拿废币雇他们截车，严禁靠近洋馆。另有个出手阔绰的灰袍人，只问过一次路，扛着黑铁匣子直奔后山那座挂满白布的庄园去了。"),
    ];
    case "briefing": return [
      say("narrator", "玛丽埃塔进门前，先在廊下掸净了围裙。沙发背后翘起一小截黑泥。"),
      say("abyssa", "……还有。袖口里。旧房子的灰，好吵。"),
      say("marietta", "瞒不过您。勇者大人，您带回的口供上，那座挂白布的房子姓克雷格。钥匙在我这里。"),
      say("marietta", "外围的杀阵已经切断，总闸也压下去了。可《宴席总簿》里，我的名字恰好写在仆人那一栏。我一开口，它只会吩咐我继续上菜。"),
      say("marietta", "请您沿总簿上的红线，找到那把空着的主位椅。椅背后是遗物结的网。把网解开，把里面的残响封好带回来。"),
      say("marietta", "三层管家身后的门通往外面。觉得不妥，尽管从那里回来。何时出发，由您决定。"),
    ];
    case "council": return [
      say("narrator", "玛丽埃塔把带回的碎铁放在茶托里。瓷面上结了一层薄霜。"),
      say("abyssa", "……王座外面炸开的那一下。和这个，味道一样。山外还有虫子在吵。一起按掉？"),
      say("marietta", "归渊密教的铁楔。请把这片留给我封存，我这就急召蕾诺尔。交给人类的证物到弩为止。"),
      say("marietta", "至于哨所，我倾向于先把通往宅邸的那条路关上。"),
      say("eustice", "他们敢盖放行戳，就该让王都看清楚，究竟是谁的印章。"),
      say("norma", "那灰袍子要是回头找人问路呢？给我留条尾巴嘛。"),
      say("narrator", "黑泥从桌边探出去半寸。你用指节轻轻敲了敲桌面，它又缩回你手边。三个人都在等你开口。"),
    ];
    case "seal": return [
      say("narrator", "茶托上那片碎铁颤了一下。艾比希斯伸手捻住铁片上最后一丝黑烟，送进了嘴里。"),
      say("narrator", "屋里的钟停了半拍。隔着腰包的旧皮革，有什么轻轻碰了一下你的掌心。第一枚原初晶石亮了起来。"),
      say("narrator", "黑泥沿着你的手腕淌回了沙发。玛丽埃塔把自己的出征名牌挂到了队伍末尾。"),
    ];
    case "epilogue": return [
      say("narrator", "茶水凉了半盏。走廊尽头，那扇一直上锁的蓝门里传出两声敲击。"),
      say("narrator", "你把封好的铁楔搁在桌角，退开一步。来人准备好的逐客词噎在了衣领里。一只白骨手浮过来，把匣子拖进阴影，骨指沿着焦痕与旧拓片一一对上。"),
      say("lenore", "……蕾诺尔。大书库的。窗帘劳驾拉严一点。啊，渊主，您坐这里就好。"),
      say("lenore", "封卷区流出来的残文，两道笔画严丝合缝。他们在庄园试过刀，下一处，该轮到我的书库了。"),
      say("lenore", "这叠排斥符文贴在护甲内侧，备份早就送到这间屋子了。……从今天起，幽蓝藏书室借我办公。"),
    ];
  }
}
