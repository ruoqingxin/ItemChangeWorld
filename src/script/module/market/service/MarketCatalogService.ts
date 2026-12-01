import { ConfigUtil } from "../../../config/ConfigUtil";
import { MarketConfigUtils } from "../utils/MarketConfigUtils";
import type { MarketGoods } from "../types/MarketTypes";

/** 为坊市页面提供已校验的商品目录，隔离生成配置的读取细节。 */
export class MarketCatalogService {
    static read(): MarketGoods[] {
        return MarketConfigUtils.read(ConfigUtil.Tables);
    }
}
