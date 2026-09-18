import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import {
  BadgeCheck,
  ChevronRight,
  Crown,
  Gem,
  History,
  LogOut,
  Settings,
  ShieldCheck,
  Star,
  Ticket,
  UserRound,
} from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { RechargeSheet } from "@/components/recharge-sheet";
import { ProfileAssetGallery } from "@/components/assets/profile-gallery";
import { Screen, WhiteEdgeWash } from "@/components/ui";
import { useAuthGuard } from "@/lib/auth-guard";
import { USE_REAL_API } from "@/lib/http";
import { gachaDetailImages } from "@/lib/gacha-assets";
import {
  formatDayLabel,
  useAccountEntitlements,
  useBondStatus,
  useMembershipStatus,
  useWalletBalance,
} from "@/hooks/use-account";
import { useSession } from "@/store/session";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTextOnLightInk,
  imageTextOnLightMuted,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";
import { membershipTierLabel, relationshipLabel } from "@lumio/shared";

const COLLECTION_HEIGHTS = [230, 196, 190, 224, 210, 198];

export default function ProfileScreen() {
  const t = useTokens();
  const router = useRouter();
  const { isAuthed, user, logout } = useSession();
  const guard = useAuthGuard();
  const wallet = useWalletBalance();
  const [recharge, setRecharge] = useState(false);
  const membership = useMembershipStatus();
  const memberTier = membership.tier;
  const isMember = membership.isMember;
  const freeLeft = membership.dailyFreeLeft;
  const dailyTotal = membership.dailyFreeTotal;
  const bond = useBondStatus();
  const { data: ents } = useAccountEntitlements(!USE_REAL_API);
  const profileBackdrop = gachaDetailImages.related[0];
  const assetBackdrop = gachaDetailImages.gifts[0];
  const collection = ents ?? [];

  return (
    <View className="flex-1">
      <Screen scene="tide" horizontalPadding={22}>
        <View>
          <Text
            style={{
              color: t.aqua,
              fontSize: 10,
              fontWeight: "800",
              letterSpacing: 2.2,
              marginBottom: 3,
            }}
          >
            LUMIO PROFILE
          </Text>
          <Text
            style={{
              color: t.fg,
              fontSize: 28,
              fontWeight: "800",
              fontFamily: displayFont,
            }}
          >
            个人中心
          </Text>
        </View>

        {/* 资料信息直接落在主图上，工具图标也不再套白色按钮 */}
        <View
          style={{
            height: 244,
            overflow: "hidden",
            backgroundColor: "#74AFC5",
            ...imageCardEdge(24),
          }}
        >
          {profileBackdrop ? (
            <Image
              source={profileBackdrop}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={180}
            />
          ) : null}
          <LinearGradient
            colors={imageTitleWashColors}
            locations={[0.56, 0.8, 1]}
            style={StyleSheet.absoluteFill}
          />
          <WhiteEdgeWash radius={24} />

          <View
            style={{
              position: "absolute",
              top: 15,
              left: 16,
              right: 14,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Text
              style={{
                color: imageTitleMuted,
                fontSize: 9,
                fontWeight: "800",
                letterSpacing: 1.8,
                ...imageTextBubbleCompact,
              }}
            >
              MY GALLERY
            </Text>
            <View
              style={{
                marginLeft: "auto",
                flexDirection: "row",
                alignItems: "center",
                gap: 15,
              }}
            >
              <Pressable accessibilityRole="button" accessibilityLabel="账号设置" onPress={() => guard({ to: "/settings" })} hitSlop={9}>
                <Settings
                  color={imageTextOnLightInk}
                  size={19}
                  strokeWidth={2}
                />
              </Pressable>
              {isAuthed ? (
                <Pressable accessibilityRole="button" accessibilityLabel="退出登录" onPress={logout} hitSlop={9}>
                  <LogOut
                    color={imageTextOnLightInk}
                    size={18}
                    strokeWidth={2}
                  />
                </Pressable>
              ) : null}
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isAuthed ? "编辑资料" : "登录 / 注册"}
            onPress={() =>
              isAuthed ? router.push("/profile/edit" as Href) : router.push("/login")
            }
            style={{
              position: "absolute",
              left: 17,
              right: 17,
              bottom: 17,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
            }}
          >
            <View
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "rgba(255,255,255,0.22)",
                borderWidth: 1.5,
                borderColor: "rgba(0,0,0,0.72)",
              }}
            >
              {isAuthed && user?.avatarUrl ? (
                <Image
                  source={{ uri: user.avatarUrl }}
                  accessibilityLabel="个人头像"
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                />
              ) : (
                <UserRound
                  color={imageTextOnLightInk}
                  size={27}
                  strokeWidth={2}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View
                style={{
                  ...imageTextBubble,
                  alignSelf: "flex-start",
                  maxWidth: "100%",
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      color: imageTitleInk,
                      fontSize: 19,
                      fontWeight: "800",
                    }}
                    numberOfLines={1}
                  >
                    {isAuthed
                      ? (user?.nickname ?? "Lumio 用户")
                      : "登录 / 注册"}
                  </Text>
                  {isAuthed ? (
                    <Text
                      style={{
                        color: imageTitleMuted,
                        fontSize: 10,
                        fontWeight: "800",
                        letterSpacing: 0.5,
                      }}
                    >
                      LV.{user?.level ?? 1}
                    </Text>
                  ) : null}
                </View>
                <Text
                  style={{
                    color: imageTitleMuted,
                    fontSize: 11,
                    fontWeight: "600",
                    marginTop: 3,
                  }}
                  numberOfLines={1}
                >
                  {isAuthed
                    ? user?.bio || (USE_REAL_API ? "管理你的资料、收藏与资产" : "已购 32 件 · 关注 18 位 · 收藏 48")
                    : "登录后收藏作品、管理资产与溯源授权"}
                </Text>
              </View>
            </View>
            <ChevronRight
              color={imageTextOnLightMuted}
              size={18}
              strokeWidth={2}
            />
          </Pressable>
        </View>

        {/* 会员与钱包合并为第二张主图，操作收进底部文字栏 */}
        <View
          style={{
            height: 202,
            overflow: "hidden",
            backgroundColor: "#294A59",
            ...imageCardEdge(24),
          }}
        >
          {assetBackdrop ? (
            <Image
              source={assetBackdrop}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={180}
            />
          ) : null}
          <LinearGradient
            colors={imageTitleWashColors}
            locations={[0.56, 0.8, 1]}
            style={StyleSheet.absoluteFill}
          />
          <WhiteEdgeWash radius={24} />
          <View
            style={{
              position: "absolute",
              top: 17,
              left: 17,
              right: 17,
            }}
          >
            <View
              style={{
                ...imageTextBubbleCompact,
                alignSelf: "flex-start",
                maxWidth: "100%",
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Crown size={17} color="#F2D287" strokeWidth={2} />
              <Text
                style={{
                  color: imageTitleInk,
                  fontSize: 15,
                  fontWeight: "800",
                }}
              >
                {isMember ? membershipTierLabel[memberTier] : "会员与资产"}
              </Text>
              <Text
                style={{
                  color: imageTitleMuted,
                  fontSize: 10,
                  fontWeight: "700",
                }}
              >
                {isMember
                  ? `今日免费 ${freeLeft}/${dailyTotal}`
                  : "每日免费扭蛋"}
              </Text>
            </View>
            <View
              style={{
                ...imageTextBubble,
                alignSelf: "flex-start",
                maxWidth: "100%",
                flexDirection: "row",
                alignItems: "center",
                gap: 22,
                marginTop: 8,
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
              >
                <Gem color={imageTitleInk} size={17} strokeWidth={2} />
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 24,
                    fontWeight: "800",
                  }}
                >
                  {wallet.diamonds}
                </Text>
                <Text
                  style={{
                    color: imageTitleMuted,
                    fontSize: 10,
                    fontWeight: "700",
                  }}
                >
                  钻石
                </Text>
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
              >
                <Ticket color={imageTitleInk} size={17} strokeWidth={2} />
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 24,
                    fontWeight: "800",
                  }}
                >
                  {wallet.gachaTickets}
                </Text>
                <Text
                  style={{
                    color: imageTitleMuted,
                    fontSize: 10,
                    fontWeight: "700",
                  }}
                >
                  扭蛋券
                </Text>
              </View>
            </View>
          </View>
          <View
            style={{
              position: "absolute",
              left: 17,
              right: 17,
              bottom: 14,
            }}
          >
            <View
              style={{
                ...imageTextBubbleCompact,
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 19,
              }}
            >
              <Pressable onPress={() => router.push("/membership" as Href)}>
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  会员权益 →
                </Text>
              </Pressable>
              <Pressable onPress={() => setRecharge(true)}>
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  充值
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="我的订单"
                onPress={() => guard({ to: "/orders" as Href })}
              >
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  我的订单
                </Text>
              </Pressable>
              <Pressable onPress={() => guard({ to: "/wallet" as Href })}>
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  资产明细
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 关系入口以图片/文字行呈现，不再包一层白卡 */}
        {bond.status === "bonded" ? (
          <Pressable
            onPress={() => router.push("/pool/pool-couple-bound" as Href)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 13,
              paddingVertical: 2,
            }}
          >
            <Image
              source={{
                uri: bond.partner?.avatarUrl ?? undefined,
              }}
              style={{
                width: 72,
                height: 72,
                ...imageCardEdge(18),
              }}
              contentFit="cover"
            />
            <View style={{ flex: 1 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Text style={{ color: t.fg, fontSize: 15, fontWeight: "800" }}>
                  {bond.type ? relationshipLabel[bond.type] : ""} ·{" "}
                  {bond.partner?.nickname ?? ""}
                </Text>
                <BadgeCheck color={t.warm} size={15} strokeWidth={2.2} />
              </View>
              <Text
                style={{
                  color: t.fgMuted,
                  fontSize: 11,
                  fontWeight: "600",
                  marginTop: 4,
                }}
              >
                纪念日 {formatDayLabel(bond.anniversary)} · 双人专属池已解锁
              </Text>
              <Text
                style={{
                  color: t.fg,
                  fontSize: 10,
                  fontWeight: "800",
                  marginTop: 7,
                }}
              >
                进入专属池 →
              </Text>
            </View>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => guard({ to: "/bond" as Href })}
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 13,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255,255,255,0.74)",
              borderStyle: "dashed",
            }}
          >
            <Text style={{ color: t.fg, fontSize: 14, fontWeight: "800" }}>
              情侣 / 闺蜜绑定
            </Text>
            <Text
              style={{
                marginLeft: "auto",
                color: t.fgMuted,
                fontSize: 10,
                fontWeight: "700",
              }}
            >
              解锁双人专属扭蛋池
            </Text>
            <ChevronRight color={t.fgMuted} size={15} strokeWidth={2} />
          </Pressable>
        )}

        <Pressable
            onPress={() => guard({ to: "/draws" as Href })}
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 10,
            }}
          >
            <History color={t.fgMuted} size={17} strokeWidth={2} />
            <Text
              style={{
                color: t.fg,
                fontSize: 12,
                fontWeight: "800",
                marginLeft: 8,
              }}
            >
              抽取记录
            </Text>
            <ChevronRight
              color={t.fgMuted}
              size={15}
              strokeWidth={2}
              style={{ marginLeft: "auto" }}
            />
          </Pressable>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 5,
          }}
        >
          <Pressable
            onPress={() => router.push("/history" as Href)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingVertical: 10,
            }}
          >
            <History color={t.fgMuted} size={17} strokeWidth={2} />
            <Text style={{ color: t.fg, fontSize: 12, fontWeight: "800" }}>
              浏览记录
            </Text>
          </Pressable>
          <View
            style={{
              width: 1,
              height: 18,
              backgroundColor: "rgba(37,60,71,0.14)",
            }}
          />
          <Pressable
            onPress={() => router.push("/favorites" as Href)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 8,
              paddingVertical: 10,
            }}
          >
            <Star color={t.fgMuted} size={17} strokeWidth={2} />
            <Text style={{ color: t.fg, fontSize: 12, fontWeight: "800" }}>
              收藏袋
            </Text>
          </Pressable>
        </View>

        {USE_REAL_API ? <ProfileAssetGallery /> : collection.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              gap: 10,
            }}
          >
            {[0, 1].map((column) => (
              <View key={column} style={{ flex: 1, gap: 10 }}>
                {collection
                  .filter((_, itemIndex) => itemIndex % 2 === column)
                  .map((e, itemIndex) => {
                    const index = itemIndex * 2 + column;
                    return (
                      <View
                        key={e.id}
                        style={{
                          height:
                            COLLECTION_HEIGHTS[
                              index % COLLECTION_HEIGHTS.length
                            ],
                          overflow: "hidden",
                          backgroundColor: t.surfaceMuted,
                          ...imageCardEdge(21),
                        }}
                      >
                        <Image
                          source={
                            gachaDetailImages.related[
                              index % gachaDetailImages.related.length
                            ] ?? e.thumbUrl
                          }
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={160}
                        />
                        <LinearGradient
                          colors={imageTitleWashColors}
                          locations={[0.56, 0.8, 1]}
                          style={StyleSheet.absoluteFill}
                        />
                        <WhiteEdgeWash radius={21} />
                        {index === 0 ? (
                          <View
                            style={{
                              position: "absolute",
                              top: 13,
                              left: 13,
                              ...imageTextBubbleCompact,
                            }}
                          >
                            <Text
                              style={{
                                color: imageTitleInk,
                                fontSize: 15,
                                fontWeight: "800",
                                fontFamily: displayFont,
                              }}
                            >
                              藏品图鉴
                            </Text>
                            <Text
                              style={{
                                color: imageTitleMuted,
                                fontSize: 8,
                                fontWeight: "800",
                                letterSpacing: 1.5,
                                marginTop: 2,
                              }}
                            >
                              {collection.length} PIECES
                            </Text>
                          </View>
                        ) : null}
                        <View
                          style={{
                            position: "absolute",
                            top: index === 0 ? 48 : 12,
                            right: 12,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <ShieldCheck
                            color={imageTextOnLightInk}
                            size={13}
                            strokeWidth={2.2}
                          />
                          <Text
                            style={{
                              color: imageTextOnLightMuted,
                              fontSize: 8,
                              fontWeight: "800",
                              letterSpacing: 0.5,
                            }}
                          >
                            VERIFIED
                          </Text>
                        </View>
                        <View
                          style={{
                            position: "absolute",
                            left: 13,
                            right: 13,
                            bottom: 13,
                          }}
                        >
                          <View
                            style={{
                              ...imageTextBubbleCompact,
                              alignSelf: "flex-start",
                              maxWidth: "100%",
                            }}
                          >
                            <Text
                              style={{
                                color: imageTitleInk,
                                fontSize: 15,
                                fontWeight: "800",
                              }}
                              numberOfLines={1}
                            >
                              {e.title}
                            </Text>
                            <Text
                              style={{
                                color: imageTitleMuted,
                                fontSize: 9,
                                fontWeight: "600",
                                marginTop: 3,
                              }}
                              numberOfLines={1}
                            >
                              {e.license} · 溯源 {e.traceId}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
              </View>
            ))}
          </View>
        ) : (
          <Text style={{ color: t.fgMuted, fontSize: 12, fontWeight: "600" }}>
            正在整理你的藏品…
          </Text>
        )}
      </Screen>
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
