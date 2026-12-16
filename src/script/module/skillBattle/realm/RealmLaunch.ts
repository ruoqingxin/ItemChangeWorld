/** 演武页和秘境开战共用的启动标记。由导航在打开界面前写入。 */
export const realmLaunch: { kind: "drill" | "run"; open: ((kind: "drill" | "run") => void) | null } = {
    kind: "drill",
    open: null,
};
