import { Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { AuthBackHeader, AuthScreen, PageTitle } from "@/components/auth";
import { useTokens } from "@/theme/tokens";

type Section = { h: string; b: string };

const DOCS: Record<"user" | "privacy", { title: string; sections: Section[] }> = {
  user: {
    title: "用户协议",
    sections: [
      { h: "1. 服务说明", b: "光与水（LUMIO）是原创头像扭蛋与社区平台，提供扭蛋抽取、作品直购、社交绑定与版权溯源等服务。使用本服务即表示你同意本协议。" },
      { h: "2. 账号与实名", b: "你需通过手机号、第三方账号等方式注册并对账号下行为负责。涉及付费、未成年保护等场景时，平台可能要求实名校验。" },
      { h: "3. 扭蛋规则", b: "各扭蛋池的稀有度、概率、库存、保底与截止时间均在池子页公开；抽取记录留存不少于 3 年。抽取结果以服务端为准，前端动画仅作展示。" },
      { h: "4. 版权与溯源", b: "付费交付的作品会嵌入隐形溯源标识，绑定购买者与订单。头像默认仅限个人使用、拒绝商用，二次传播需获授权或付费。" },
      { h: "5. 禁止行为", b: "禁止上架 AI 生成作品、盗用他人作品、恶意刷单或破坏平台。违规将按警告→限购→限上架→封号→封设备分级处置，可申诉。" },
      { h: "6. 未成年保护", b: "未成年用户的消费与内容浏览受相应限制，监护人可申请管理。" },
    ],
  },
  privacy: {
    title: "隐私政策",
    sections: [
      { h: "1. 最小必要收集", b: "我们仅在实现功能所必需时收集信息（如手机号用于登录、订单信息用于交付）。登录阶段不索取定位、相机、通讯录等权限。" },
      { h: "2. 信息用途", b: "收集的信息用于账号鉴权、订单与权益交付、版权溯源与风控、以及法律法规要求的留存，不用于与服务无关的用途。" },
      { h: "3. 第三方登录", b: "使用微信/QQ/Apple 登录时，我们仅获取完成登录所需的最少标识；你可在「账号与设置」中随时解绑。" },
      { h: "4. 信息安全", b: "密码经加密存储，交付链接为签名短时链接。我们采取合理措施保护你的数据安全。" },
      { h: "5. 你的权利", b: "你可查询、更正账号信息，换绑手机号，或注销账号。注销后，账号及关联数据将按规定删除。" },
    ],
  },
};

export default function LegalScreen() {
  const t = useTokens();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const data = DOCS[doc === "privacy" ? "privacy" : "user"];
  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title={data.title} subtitle="占位文本，正式条款以最终发布版本为准" />
      <View style={{ gap: 18 }}>
        {data.sections.map((s) => (
          <View key={s.h} style={{ gap: 6 }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: t.fg }}>{s.h}</Text>
            <Text style={{ fontSize: 13, fontWeight: "500", color: t.fgMuted, lineHeight: 21 }}>{s.b}</Text>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}
