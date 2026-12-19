/** 符箓效果说明文本：战斗演武与物品详情共用同一份描述，数值来自 realm_talisman 配置。 */
import type { TalismanDef } from "./RealmTypes";

/** 地 / 天 / 仙三阶符箓的符牌短效果与完整说明，数值以战斗内核按比例结算为准。 */
const HIGH_SHORT: Record<string, string> = {
    forgeBlade: "借盾伤92+", twinMerge: "双刃90·合击", unplate: "卸甲22·伤80", toxinHeal: "回95·借毒至130",
    springHeal: "回90·复制治疗", rootBarrier: "盾90·溢疗盾60", xuanwuWard: "抵120·溢伤减半", tideShift: "夺进度·即普攻",
    frostSeal: "盾95·旧盾冰封", kindleBurn: "伤90·双倍引爆", burnContract: "借增益伤92+", sunStrike: "额外普攻+65穿甲",
    ridgeGuard: "盾100·叠至140", moveMountain: "攻+20~30·即出手", sinkEarth: "破盾100·伤85", misfortune: "伤80·转毒火60",
    stealArt: "伤85·夺法或加灵", invert: "回85·反转或盾",
    myriadSwords: "剑击45%B·复制两遍", whiteTiger: "穿盾65%B+盾伤40%B", armory: "伤45%B·敌普攻反噬", longevity: "上限+60%H·回30%B",
    guKing: "伤45%B·毒40%B·夺药", jianmu: "回55%B·血化攻", cangming: "盾55%B·吞下一招", coldPrison: "伤45%B·时停两次行动",
    heavenRiver: "回55%B·伤35%B·清负", burnHeaven: "破防70%B+最多40%B", vermilion: "回40%B·立命契", prairieFire: "伤55%B·六团灼烧",
    buzhou: "盾40%B·三招各限10%B", earthVein: "伤60%B·夺甲化攻", prisonSeal: "伤55%B·盾30%B·封招", heavenSecret: "盾50%B·三选一组合",
    forbidArt: "伤50%B·截获敌术", sevenStars: "伤/疗75%B·按血自动择一",
    immortalSlash: "50%B伤·残血斩决", openHeaven: "切上限40%M~120%B", returnSoul: "阵亡后满血再战", daoFruit: "三枚道果替命",
    traceLight: "回60%B+盾·满血", shiftCalamity: "回L+40%B·伤L+55%B", calamityEnd: "伤65%B·四息追债", goldenCrow: "两次35%B·五次复制",
    stateAltar: "六息代死·伤归己", fengshan: "60%B盾·三印定胜负", avatar: "满血接手·三张虚符", returnVoid: "舍战携物归宗",
};

const HIGH_DESC: Record<string, string> = {
    forgeBlade: "立即造成92直伤；按当前盾量加伤：前80点盾每点加0.5（最多加40），超出80的部分每点加0.25，加伤上限为40＋2×施放前基础物攻；保留全部盾。",
    twinMerge: "立即打出两刃各45；随后6秒内下一张剑雨、连火、火鸦或落岩在首段时合为一击并加30基础伤害；没有后续符也能打出双刃。",
    unplate: "先驱散敌全部普通护甲增益，再减甲22持续10秒并造成80伤害；驱散成功时首次命中另加25。",
    toxinHeal: "立即回复95；读取自身施加在敌人身上的剩余毒伤总量，再回复其50%，最多加35，毒照常跳。",
    springHeal: "立即回复90；将自身未来3秒内持续治疗的每一跳复制一份立即结算，额外最多45，原治疗保留。",
    rootBarrier: "获得90盾持续8秒；随后6秒内自身治疗的溢出量等额转盾，累计再给60，每层持续6秒，归元治疗除外。",
    xuanwuWard: "8秒内护甲后、普通盾前累计抵挡120点直接伤害；首次超额的溢出部分再减半，追加减免最多30，随后结束。",
    tideShift: "敌普攻进度回退80个百分点（最低0）；自身推进100个百分点，再加实际回退量的一半。",
    frostSeal: "获得95盾持续8秒；指定自身一层已有普通盾冰封6秒，期间仍正常挡伤计时，但不被普通驱散、削盾、窃取或改期。",
    kindleBurn: "立即造成90直伤；从自身施加的灼烧中按最近跳伤顺序提前引爆最多30点余伤，按双倍造成独立火伤，超额按原时间保留。",
    burnContract: "立即造成92直伤；读取自身剩余时间最长的普通属性增益，每满1秒加5，最多加30，该增益保留。",
    sunStrike: "立即额外发动一次本体普攻，此击加65基础伤害并忽略护甲；保留原进度与下次出手时间。",
    ridgeGuard: "获得100盾持续8秒；将已有普通盾剩余时间延至至少8秒，按旧盾总量的40%再加盾，最多加40。",
    moveMountain: "物攻提高20持续10秒，另将施放前自身护甲的一半计入该增益（最多再加10），护甲不减；随后立即推进100个百分点。",
    sinkEarth: "永久削掉敌最多100点普通盾，再造成85伤害；随后4秒内敌方新获普通盾量减半。",
    misfortune: "造成80伤害并清除自身全部普通毒火，将其未结算伤害按原时序转给敌方，最多60，超额清除。",
    stealArt: "造成85伤害；夺取敌方剩余时间最长的一项普通属性增益，持续至少6秒、最多10秒；无可夺目标则自身灵性加15持续8秒。",
    invert: "清除自身全部普通属性减益并立即回复85；将其中绝对值最大的一项翻为等额增益持续8秒；无减益则获得60盾持续6秒。",
    myriadSwords: "立即打出45%B剑击，再发动一次不耗进度的本体普攻；将这次普攻命中时本体及友方附击的防御前伤害合为剑谱并复制两遍，每遍保底20%B、上限40%B。",
    whiteTiger: "本击跳过普通盾、护甲和单次格挡，造成65%B伤害；再按敌当前普通盾总量追加等量伤害，最多40%B，同样穿透，敌盾原封不动。",
    armory: "造成45%B伤害；敌方下一次本体普攻改为打向自己，该击防御前伤害至少35%B、最多90%B；敌无普攻模块则当场追加45%B。",
    longevity: "本战最大生命上限提高60%H，同时当前生命增加60%H，再治疗30%B；战后恢复原上限，只截断超额生命。",
    guKing: "造成45%B直伤并植入总量40%B的四跳普通蛊毒；夺走敌方下一次主动治疗整单，按其原始治疗量反向扣敌生命并等量治疗己方，各最多45%B。",
    jianmu: "立即恢复55%B；把min(当前生命×10%，施放前基础物攻×100%，25%B)写入本场基础物攻，不扣生命；立即发动一次本体普攻。",
    cangming: "先给55%B盾；下一次敌方直接攻击按整招收走，取消该招全部伤害段及敌对附效，再将整招防御前伤害合为一道潮击返还，最低35%B、最高100%B。",
    coldPrison: "造成45%B伤害；立刻进入两次单方行动：每步选一次本体普攻（附加20%B），或消耗一张施放时已在符匣的凡至地阶实物符；期间战斗时钟、公共间隔、进度、持续伤害与治疗、限时状态等全部暂停。",
    heavenRiver: "自身回复55%B、敌受35%B伤害；清除自身全部可清负面，并驱散敌方全部攻击向普通正面（属性增益、限次强化、待发反击），不再清除敌盾与防御向增益。",
    burnHeaven: "先焚毁敌方全部普通盾、可破独立法障、普通减伤和本阶段可破保命契约，再造成70%B直伤；每焚毁一种防御类别追加10%B，最多四类。",
    vermilion: "立即回复40%B并立下命契；本场下一次生命将归零时截住整次致命扣血，生命设为当前上限的60%，清除普通毒火，造成40%B神火反击；可被焚天破除。",
    prairieFire: "立即斩出55%B伤害；把敌身上每一类普通负面各复制为一团12%B的独立灼烧，额外自带三团，总计最多六团，每团两秒两跳；被提前净化则在净化者身上立即结算余伤。",
    buzhou: "立即获得40%B盾；本场接下来三招敌方直接攻击，每一整招最多扣除10%B生命，单段与多段共享额度，超额消失。",
    earthVein: "立即造成60%B伤害；将敌方当前正护甲挖走并凝成己方本场基础护甲，最多30点，不足15点时补到15点；夺来的每点护甲另造3点穿甲伤害。",
    prisonSeal: "造成55%B伤害、给自身30%B盾；施放前从敌方已公开的主动招式中选一招按封印等级结算：普通招本场禁发，核心招打断蓄力并令下一次延后3秒且数值降低30%；无可选则剥夺敌方接下来两次本体普攻。",
    heavenSecret: "立即给50%B盾；从三条双符组合中选一条同刻按顺序完整施放（五雷→铸锋 / 回澜→玄武 / 移山→借阳），不扣实物、不占额外符位、不产生封禅法印。",
    forbidArt: "立即造成50%B伤害；截获敌方下一招可夺普通主动术，敌方照付代价、原术取消，原符位暂变为该术由玩家免费施放一次；无可夺则获得破法印：追加35%B伤害并清除全部敌方普通增益。",
    sevenStars: "施放时按当前状态自动择一：自身已损失生命达到30%B时行天权，治疗75%B，溢出治疗转为穿甲直伤；否则行天枢，打75%B直伤，未造成的生命伤害按差额转为己盾；差额最多75%B。界面只显示本次将走的分支与数值，不做双分支预演。",
    immortalSlash: "目标生命不高于min(35%M，100%B)时立即斩决，越过道果、朱雀、还魂及普通保命；否则造成50%B仙法扣血并留剑痕4秒，剑痕期间目标受任意直接伤害后入线即斩决。",
    openHeaven: "从敌方当前阶段生命上限中永久切走min(40%M，120%B)，保留至少1点上限，并按实际切走量扣除当前生命，按仙法扣血；此后治疗与复生都受新上限约束，转阶段后恢复。",
    returnSoul: "携入符匣待命，阵亡且本次仙阶机会仍在时可耗符还魂：重建角色，生命回满至当前有效上限，清除自身普通状态和本方待发攻击，获得50%B普通盾，普攻进度设为100%。",
    daoFruit: "立即回满并凝成三枚道果；同一根动作至多碎一果，首个致死段改为生命上限的50%，敌人再受25%B仙法扣血；道果先于朱雀触发。",
    traceLight: "回看本阶段最近5秒快照，恢复生命与普通盾最高的一刻（可手选），清除普通负面，再给60%B普通盾和一次不耗进度的普攻；敌方已受伤害照留。",
    shiftCalamity: "累计本阶段最近4秒由敌人造成的实际生命损失L；先恢复min(L，100%B)＋40%B生命，再令敌方承受min(L，100%B)＋55%B仙法扣血。",
    calamityEnd: "立即造成65%B仙法扣血并点燃四息劫香；第4秒按敌方当前有效上限减当前生命的缺口额外造成等量仙法扣血，上限150%B；提前转阶段则香灭。",
    goldenCrow: "立即发出两道各35%B直伤；随后本场每次自然本体普攻或玩家主动使用凡至地阶实物符时，完整再施一次，最多兑现5次；复制不耗库存、不占公共间隔、不产生法印。",
    stateAltar: "立一方山河持续6秒；期间一切针对自身的敌方伤害改由山河承受，己方生命与盾不扣；到时敌人承受55%B＋min(R，100%B)仙法扣血，R为转走的原应扣血与扣盾总额。",
    fengshan: "把本阶段剩余战斗改为三印争夺：立即给己方60%B盾并占一印；双方各自每累计max(30%H，15%M)有效战果取一印，取印间隔至少2秒；先集齐三印者令对手本阶段生命归零。",
    avatar: "本体封存，化身以H生命和本体基础属性接战8秒；化身自带三枚一次性虚符（借阳、玄武、劫火）并立即额外普攻一次；化身离开时伤势与负面消失。",
    returnVoid: "放弃当前遭遇，按特殊撤离结束本次探索：保留已穿戴装备和已入包物品，消耗本符，不获得正常撤离额外奖励；每次探索限成功一次，封锁区域与首领战不可发动。",
};

/** 四舍五入到整数，界面数字只显示整数。 */
function number(value: number): string {
    return String(Math.round(value));
}

/** 四舍五入到一位小数；正好是整数时不补 0。 */
function tenth(value: number): string {
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** 延迟、持续等秒数保留一位小数。 */
function second(value: number): string {
    return tenth(value);
}

export function describeTalisman(def: TalismanDef): string {
    const amount = def.amount == null ? 0 : number(def.amount);
    const duration = def.duration == null ? "" : `，持续 ${number(def.duration)} 秒`;
    const delay = def.delay ? `，${number(def.delay)} 秒后` : "";
    if (def.kind === "hit") return `${delay}造成 ${amount} 点术法伤害${def.pierce ? `，忽略 ${number(def.pierce * 100)}% 护甲` : ""}`;
    if (def.kind === "multi") return `${def.hits?.map(hit => number(hit.amount)).join(" / ") ?? amount} 点分段伤害`;
    if (def.kind === "stat") return `令${def.stat === "armor" ? "护甲" : def.stat === "atk" ? "物攻" : def.stat === "speed" ? "速度" : "灵性"} ${def.amount! > 0 ? "+" : ""}${amount}${duration}`;
    if (def.kind === "edge") return `下次普攻基础增加 ${amount}${duration}`;
    if (def.kind === "poison" || def.kind === "burn") return `每秒 ${amount}，共 ${def.ticks} 次`;
    if (def.kind === "heal" || def.kind === "hot") return `回复 ${amount}${delay || (def.ticks ? `，共 ${def.ticks} 跳` : "")}`;
    if (def.kind === "cleansePoison") return "清除全部可解普通中毒";
    if (def.kind === "speedHit") return `速度较高时造成 ${number(def.alt ?? def.amount)} 点伤害，否则 ${amount}`;
    if (def.kind === "shred") return `先削盾至多 ${number(def.shred)}，再造成 ${amount} 点伤害`;
    if (def.kind === "dispelDebuff") return "净化一个普通减益";
    if (def.kind === "payHit") return `支付 ${number(def.pay)} 生命，造成 ${amount} 点伤害`;
    if (def.kind === "payStat") return `支付 ${number(def.pay)} 生命，提升属性 ${amount}${duration}`;
    if (def.kind === "shield") return `获得 ${amount} 点护盾${duration}`;
    if (def.kind === "rock") return `${duration}内减免下次直接攻击 ${number((def.ratio ?? 0) * 100)}%`;
    if (def.kind === "execute") return `造成 ${amount} 点伤害；目标生命不高于 30% 时改为 ${number(def.alt)}`;
    if (def.kind === "progress") return `普攻进度增加 ${number(def.amount! * 100)} 个百分点`;
    if (def.kind === "dispelBuff") return "驱散敌方一个普通增益";
    if (def.kind === "wheel") return `去程造成 ${amount} 点伤害，${number(def.delay ?? 0)} 秒后返程再造成 ${amount} 点，返程忽略 ${number((def.pierce ?? 0) * 100)}% 护甲`;
    if (def.kind === "batchShield") return `分批获得护盾 ${hitText(def)}，每层持续 ${number(def.duration ?? 0)} 秒`;
    if (def.kind === "chargeEdge") return `${number(def.duration ?? 0)} 秒内下一次普攻额外造成 ${amount} 点，每 ${number(def.delay ?? 0)} 秒再加 ${number(def.alt ?? 0)} 点，上限 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "weakenStrike") return `${number(def.duration ?? 0)} 秒内敌方接下来 ${def.ticks ?? 0} 次普攻物攻降低 ${number((def.amount ?? 0) * 100)}%`;
    if (def.kind === "rampPoison") return `递增毒伤 ${hitText(def)}`;
    if (def.kind === "bee") return `${number(def.duration ?? 0)} 秒内每次普攻追加 ${amount} 点，最多 ${def.ticks ?? 0} 次`;
    if (def.kind === "reflect") return `${number(def.duration ?? 0)} 秒内反弹普攻实际生命损失的 ${number((def.ratio ?? 0) * 100)}%，最多 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "lowHeal") return `恢复 ${amount} 点；生命不高于 ${number((def.ratio ?? 0) * 100)}% 时改为 ${number(def.alt ?? 0)} 点`;
    if (def.kind === "leech") return `${number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次普攻命中各恢复 ${amount} 点`;
    if (def.kind === "shieldHit") return `造成 ${amount} 点；自身有护盾时改为 ${number(def.alt ?? 0)} 点`;
    if (def.kind === "progressHit") return `造成 ${amount} 点，敌方普攻进度每 10% 再加 ${number(def.alt ?? 0)} 点，最多再加 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "flatGuard") return `${number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次直接攻击各最多减免 ${amount} 点`;
    if (def.kind === "pause") return `暂停敌方普攻进度 ${number(def.duration ?? 0)} 秒`;
    if (def.kind === "purify") return "清除全部普通中毒和灼烧，并清除 1 个普通减益";
    if (def.kind === "burnHit") return `造成 ${amount} 点；目标灼烧时改为 ${number(def.alt ?? 0)} 点`;
    if (def.kind === "bloodHit") return `造成 ${amount} 点，已损失生命每满 10% 再加 ${number(def.alt ?? 0)} 点`;
    if (def.kind === "overGuard") return `${number(def.duration ?? 0)} 秒内减免超过 ${amount} 点的部分，累计最多 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "drum") return `${number(def.duration ?? 0)} 秒内接下来的普攻额外增加 ${hitText(def)} 点`;
    if (def.kind === "armorHit") return `造成 ${amount} 点，另加当前护甲的 ${number((def.ratio ?? 0) * 100)}%，额外部分上限 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "dynamicArmor") return `${number(def.duration ?? 0)} 秒内按已损生命获得 ${amount}～${number(def.cap ?? 0)} 点护甲`;
    if (def.kind === "rewind") return `敌方普攻进度回退 ${number((def.amount ?? 0) * 100)} 个百分点`;
    if (def.kind === "sunder") return `${number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次直接攻击忽略 ${number((def.pierce ?? 0) * 100)}% 护甲`;
    if (def.kind === "buffHit") return `造成 ${amount} 点；目标有普通增益时改为 ${number(def.alt ?? 0)} 点`;
    if (def.kind === "convertShield") return `消耗最多 ${amount} 点护盾，按 ${number((def.ratio ?? 0) * 100)}% 恢复生命，最多 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "decoy") return `${number(def.duration ?? 0)} 秒内替身代受下一次普攻，最多 ${number(def.cap ?? 0)} 点`;
    if (def.kind === "seal") return `驱散最多 ${def.ticks ?? 0} 个普通增益，并削减最多 ${number(def.shred ?? 0)} 点护盾`;
    if (def.kind === "banner") return `${number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 张攻伐符基础伤害提高 ${number((def.ratio ?? 0) * 100)}%`;
    if (def.kind === "thunder") return `先削甲 ${number(def.shred ?? 0)}，持续 ${number(def.duration ?? 0)} 秒，再按减甲后的护甲结算五雷共 ${number((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
    if (def.kind === "parry") return `${number(def.duration ?? 0)} 秒内下一次直接攻击减伤 ${number((def.ratio ?? 0) * 100)}%，最多 ${number(def.cap ?? 0)}，成功后反击 ${number(def.amount ?? 0)}`;
    if (def.kind === "hone") return `${number(def.duration ?? 0)} 秒内前 ${def.ticks ?? 0} 次普攻各加 ${number(def.amount ?? 0)}，并忽略 ${number((def.pierce ?? 0) * 100)}% 护甲`;
    if (def.kind === "poisonStrike") return `造成 ${number(def.amount ?? 0)}，每秒 ${number(def.alt ?? 0)} 毒伤共 ${def.ticks ?? 0} 次，物攻降低 ${number(def.cap ?? 0)}，持续 ${number(def.duration ?? 0)} 秒`;
    if (def.kind === "bloom") return `立即回复 ${number(def.amount ?? 0)}。${number(def.duration ?? 0)} 秒内首次普攻命中再回复 ${number(def.alt ?? 0)}，并追加 ${number(def.cap ?? 0)} 伤害`;
    if (def.kind === "cocoon") return `获得 ${number(def.amount ?? 0)} 点护盾，持续 ${number(def.duration ?? 0)} 秒。该层被打破且仍然存活时回复 ${number(def.alt ?? 0)}`;
    if (def.kind === "wither") return `敌速度降低 ${number(def.cap ?? 0)}，持续 ${number(def.duration ?? 0)} 秒。立即回复 ${number(def.amount ?? 0)}，再每秒回复 ${number(def.alt ?? 0)} 共 ${def.ticks ?? 0} 次`;
    if (def.kind === "frost") return `造成 ${number(def.amount ?? 0)}，敌速度降低 ${number(def.cap ?? 0)}，持续 ${number(def.duration ?? 0)} 秒`;
    if (def.kind === "tide") return `回复 ${number(def.amount ?? 0)} 并获得 ${number(def.alt ?? 0)} 点护盾，持续 ${number(def.duration ?? 0)} 秒。满血可用`;
    if (def.kind === "clepsydra") return `自身进度增加 ${number((def.amount ?? 0) * 100)} 个百分点，敌普攻暂停 ${second(def.duration ?? 0)} 秒`;
    if (def.kind === "wash") return `清除最多 ${def.ticks ?? 0} 项普通减益，再回复 ${number(def.amount ?? 0)}；每清除 1 项额外回复 ${number(def.alt ?? 0)}`;
    if (def.kind === "brand") return `造成 ${number(def.amount ?? 0)}；目标灼烧时改为 ${number(def.cap ?? 70)}，再每秒灼烧 ${number(def.alt ?? 0)} 共 ${def.ticks ?? 0} 次`;
    if (def.kind === "melt") return `造成 ${number(def.amount ?? 0)}。${number(def.duration ?? 0)} 秒内敌接下来 ${def.ticks ?? 0} 次普攻物攻降低 ${number((def.shred ?? 0) * 100)}%`;
    if (def.kind === "beacon") return `速度提高 ${number(def.amount ?? 0)}，持续 ${number(def.duration ?? 0)} 秒。期间首次普攻命中施加每秒 ${number(def.alt ?? 0)} 的灼烧，共 ${def.ticks ?? 0} 次`;
    if (def.kind === "emberDash") return `造成 ${number(def.amount ?? 0)}，${second(def.delay ?? 0)} 秒后再造成 ${number(def.alt ?? 0)}，并推进自身 ${number((def.shred ?? 0) * 100)} 个百分点`;
    if (def.kind === "quake") return `造成 ${number(def.amount ?? 0)}，敌普攻进度回退 ${number((def.shred ?? 0) * 100)} 个百分点`;
    if (def.kind === "rampart") return `获得 ${number(def.amount ?? 0)} 点护盾，持续 ${number(def.duration ?? 0)} 秒，并提高护甲 ${number(def.alt ?? 0)}，持续 ${number(def.delay ?? 0)} 秒`;
    if (def.kind === "plummet") return `敌物攻降低 ${number(def.amount ?? 0)}、速度降低 ${number(def.alt ?? 0)}，持续 ${number(def.duration ?? 0)} 秒；目标已带降攻或降速时改为降低 ${number((def.amount ?? 12) + 6)} 与 ${number((def.alt ?? 4) + 2)}；两项可分别净化`;
    if (def.kind === "stake") return `获得 ${number(def.amount ?? 0)} 点护盾，持续 ${number(def.duration ?? 0)} 秒。${number(def.delay ?? 0)} 秒内前 ${def.ticks ?? 0} 次直接攻击各抵 ${number(def.alt ?? 0)}，每次成功抵挡推进 ${number((def.shred ?? 0) * 100)} 个百分点`;
    if (def.kind === "mirror") return `驱散最多 ${def.ticks ?? 0} 项普通增益，每驱散 1 项使本次伤害与自身护盾各加 ${number(def.alt ?? 12)}，再造成 ${number(def.amount ?? 62)}`;
    if (def.kind === "verdict") return `造成 ${number(def.amount ?? 0)}。${number(def.delay ?? 0)} 秒后再造成 ${number(def.alt ?? 0)}；若此时敌生命不高于 ${number((def.shred ?? 0) * 100)}%，改为先削盾 ${number(def.pierce ?? 0)} 再造成 ${number(def.ratio ?? 0)}`;
    if (def.kind === "stepStar") return `灵性提高 ${number(def.amount ?? 0)}，持续 ${number(def.duration ?? 0)} 秒，再推进自身 ${number((def.shred ?? 0) * 100)} 个百分点`;
    if (def.kind === "ward") return `清除全部普通毒火，再获得 ${number(def.amount ?? 0)} 点护盾，持续 ${number(def.duration ?? 0)} 秒`;
    if (HIGH_DESC[def.kind]) return HIGH_DESC[def.kind];
    return `${def.role}符`;
}

function hitText(def: TalismanDef): string {
    return def.hits?.map(hit => number(hit.amount)).join("+") ?? "";
}

/** 符牌短效果，压缩到符牌右侧一行内。 */
export function shortTalismanEffect(def: TalismanDef): string {
    const n = (value: number) => number(value);
    switch (def.kind) {
        case "hit":
            return def.delay
                ? `${n(def.amount ?? 0)} · 延迟${n(def.delay)}秒`
                : `伤害 ${n(def.amount ?? 0)}${def.pierce ? ` · 穿${n(def.pierce * 100)}%` : ""}`;
        case "multi":
            return `伤害 ${def.hits?.map(hit => n(hit.amount)).join("+") ?? n(def.amount ?? 0)}`;
        case "stat": {
            const label = def.stat === "armor" ? "甲" : def.stat === "atk" ? "攻" : def.stat === "speed" ? "速" : "灵";
            const value = def.amount ?? 0;
            return `${label} ${value > 0 ? "+" : "−"}${n(Math.abs(value))}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
        }
        case "edge":
            return `下击 +${n(def.amount ?? 0)}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
        case "poison":
        case "burn":
            return `每跳 ${n(def.amount ?? 0)} · ${def.ticks ?? 0}次`;
        case "heal":
            return `回复 ${n(def.amount ?? 0)}${def.delay ? ` · 延迟${n(def.delay)}秒` : ""}`;
        case "hot":
            return `回复 ${n(def.amount ?? 0)} · ${def.ticks ?? 0}跳`;
        case "cleansePoison":
            return "清除中毒";
        case "speedHit":
            return `伤害 ${n(def.alt ?? def.amount ?? 0)}/${n(def.amount ?? 0)}`;
        case "shred":
            return `削盾${n(def.shred ?? 0)} · 伤害${n(def.amount ?? 0)}`;
        case "dispelDebuff":
            return "净化减益";
        case "payHit":
            return `损血${n(def.pay ?? 0)} · 伤害${n(def.amount ?? 0)}`;
        case "payStat":
            return `损血${n(def.pay ?? 0)} · 属性+${n(def.amount ?? 0)}`;
        case "shield":
            return `护盾${n(def.amount ?? 0)}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
        case "rock":
            return `减伤${n((def.ratio ?? 0) * 100)}%${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
        case "execute":
            return `伤害 ${n(def.amount ?? 0)}/${n(def.alt ?? 0)}`;
        case "progress":
            return `普攻 +${n((def.amount ?? 0) * 100)}%`;
        case "dispelBuff":
            return "驱散增益";
        case "wheel":
            return `往返各 ${n(def.amount ?? 0)}`;
        case "batchShield":
            return `分批补盾 ${compactHits(def)}`;
        case "chargeEdge":
            return `下击蓄力 +${n(def.amount ?? 0)}～${n(def.cap ?? 0)}`;
        case "weakenStrike":
            return `敌普攻物攻 −${n((def.amount ?? 0) * 100)}%×${def.ticks ?? 0}`;
        case "rampPoison":
            return `递增毒伤共 ${n((def.hits ?? []).reduce((sum, hit) => sum + hit.amount, 0))}`;
        case "bee":
            return `普攻追伤 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
        case "reflect":
            return `普攻反伤 ${n((def.ratio ?? 0) * 100)}%`;
        case "lowHeal":
            return `恢复 ${n(def.amount ?? 0)}／${n(def.alt ?? 0)}`;
        case "leech":
            return `命中回血 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
        case "shieldHit":
            return `有盾伤害 ${n(def.alt ?? 0)}`;
        case "progressHit":
            return `伤害 ${n(def.amount ?? 0)}～${n((def.amount ?? 0) + (def.cap ?? 0))}`;
        case "flatGuard":
            return `每击减 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
        case "pause":
            return `暂停普攻 ${n(def.duration ?? 0)} 秒`;
        case "purify":
            return "解毒灭火，除 1 减益";
        case "burnHit":
            return `灼烧时伤害 ${n(def.alt ?? 0)}`;
        case "bloodHit":
            return "血越少伤害越高";
        case "overGuard":
            return `单击超 ${n(def.amount ?? 0)} 抵扣`;
        case "drum":
            return `普攻 +${compactHits(def, "／")}`;
        case "armorHit":
            return `护甲增伤，最高 ${n((def.amount ?? 0) + (def.cap ?? 0))}`;
        case "dynamicArmor":
            return `残血护甲 +${n(def.amount ?? 0)}～${n(def.cap ?? 0)}`;
        case "rewind":
            return `普攻回退 ${n((def.amount ?? 0) * 100)} 点进度`;
        case "sunder":
            return `穿甲 ${n((def.pierce ?? 0) * 100)}%×${def.ticks ?? 0}`;
        case "buffHit":
            return `敌有增益伤害 ${n(def.alt ?? 0)}`;
        case "convertShield":
            return `护盾转血 ${n((def.ratio ?? 0) * 100)}%`;
        case "decoy":
            return `替身挡普攻 ≤${n(def.cap ?? 0)}`;
        case "seal":
            return `驱散 ${def.ticks ?? 0} 项，削盾 ${n(def.shred ?? 0)}`;
        case "banner":
            return `两张攻符增伤 ${n((def.ratio ?? 0) * 100)}%`;
        case "thunder":
            return `削甲${n(def.shred ?? 0)}，五雷${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
        case "parry":
            return `挡一击，反击${n(def.amount ?? 0)}`;
        case "hone":
            return `${def.ticks ?? 0}击加${n(def.amount ?? 0)}穿甲`;
        case "poisonStrike":
            return `毒击共${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}，降攻${n(def.cap ?? 0)}`;
        case "bloom":
            return `回${n(def.amount ?? 0)}，命中再回${n(def.alt ?? 0)}`;
        case "cocoon":
            return `盾${n(def.amount ?? 0)}，破盾回${n(def.alt ?? 0)}`;
        case "wither":
            return `降速${n(def.cap ?? 0)}，回共${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
        case "frost":
            return `伤${n(def.amount ?? 0)}，降速${n(def.cap ?? 0)}`;
        case "tide":
            return `回${n(def.amount ?? 0)}，盾${n(def.alt ?? 0)}`;
        case "clepsydra":
            return `自进${n((def.amount ?? 0) * 100)}，敌停${second(def.duration ?? 0)}秒`;
        case "wash":
            return `解${def.ticks ?? 0}项，回${n(def.amount ?? 0)}`;
        case "brand":
            return `直伤${n(def.amount ?? 0)}，灼烧${n((def.alt ?? 0) * (def.ticks ?? 0))}`;
        case "melt":
            return `伤${n(def.amount ?? 0)}，弱敌${def.ticks ?? 0}击`;
        case "beacon":
            return `提速${n(def.amount ?? 0)}，点火${n((def.alt ?? 0) * (def.ticks ?? 0))}`;
        case "emberDash":
            return `两击${n((def.amount ?? 0) + (def.alt ?? 0))}，自进${n((def.shred ?? 0) * 100)}`;
        case "quake":
            return `伤${n(def.amount ?? 0)}，敌退${n((def.shred ?? 0) * 100)}`;
        case "rampart":
            return `盾${n(def.amount ?? 0)}，护甲加${n(def.alt ?? 0)}`;
        case "plummet":
            return `降攻${n(def.amount ?? 0)}，降速${n(def.alt ?? 0)}`;
        case "stake":
            return `盾${n(def.amount ?? 0)}，挡${def.ticks ?? 0}击催攻`;
        case "mirror":
            return `驱${def.ticks ?? 0}项，伤${n(def.amount ?? 0)}`;
        case "verdict":
            return `两击${n((def.amount ?? 0) + (def.alt ?? 0))}，残血${n((def.amount ?? 0) + (def.ratio ?? 0))}`;
        case "stepStar":
            return `灵性加${n(def.amount ?? 0)}，自进${n((def.shred ?? 0) * 100)}`;
        case "ward":
            return `清毒火，盾${n(def.amount ?? 0)}`;
        default:
            return HIGH_SHORT[def.kind] ?? def.role;
    }
}

/** 相同后续段写成 30+25×2，否则按分隔符连起来。 */
function compactHits(def: TalismanDef, separator = "+"): string {
    const hits = def.hits ?? [];
    if (!hits.length) return "";
    const rest = hits.slice(1);
    if (rest.length > 1 && rest.every(hit => hit.amount === rest[0].amount)) {
        return `${number(hits[0].amount)}+${number(rest[0].amount)}×${rest.length}`;
    }
    return hits.map(hit => number(hit.amount)).join(separator);
}

