/** Edition 1 remains available to the reader and the journal for saved acknowledgements. */
export function reefReturnLines(onSite: boolean) {
  return [
    {speaker: "narrator", text: onSite
      ? "潮水从木栈道底下退了出去。诺玛蹲在最后一根立柱旁，把缠在钉子上的细铜丝拨了个面。"
      : "回到洋馆，队伍把栈道立柱上的铜丝结照样画了下来。诺玛接过纸，转了半圈。"},
    {speaker: "norma", text: "「喏，瞧这根朝外翘的小尾巴。王都黑街的暗记，叫自己人绕道走。」"},
    {speaker: "narrator", text: "她拿指甲沿着弯钩划了一圈。"},
    {speaker: "norma", text: "「黑礁这条道，潮一退，村里人就背着篓子来。没户籍的也能捡一篓，换顿饭吃。」"},
    {speaker: "norma", text: "「这半个月，来了帮生面孔。连人带篓子往海里掀，倒叫讨饭吃的绕道！」"},
    {speaker: "narrator", text: "咔嚓。诺玛咬碎了嘴里的棒棒糖。"},
    {speaker: "norma", text: "「下趟咱们赶在采潮的人前头来。我倒要看看，谁还敢堵这条栈道。」"},
  ];
}
