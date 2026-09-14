import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, usePathname, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  homeAdHref,
  type HomeAdPlacement,
  type PublicHomeAd,
} from "@lumio/shared";
import { api } from "@/lib/api";
import { resolveHomeAdImageUrl } from "@/lib/api-media";
import { API_BASE } from "@/lib/http";
import { WhiteEdgeWash } from "@/components/ui";
import {
  displayFont,
  imageCardEdge,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
} from "@/theme/tokens";

export function useHomeAdvertisements() {
  const focused = usePathname() === "/";
  const [active, setActive] = useState(AppState.currentState === "active");
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
      setNow(performance.now());
    });
    return () => listener.remove();
  }, []);
  const enabled = focused && active;
  const query = useQuery({
    queryKey: ["home-advertisements"],
    queryFn: api.getHomeAdvertisements,
    enabled,
    staleTime: 0,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  // Expiry follows server time, so a device with an incorrect clock cannot keep
  // an expired advert visible. Failed refreshes never fall back to stale adverts.
  const serverNow = query.data
    ? Date.parse(query.data.serverTime) +
      Math.max(0, now - query.data.requestStartedAt)
    : now;
  return query.isError
    ? []
    : (query.data?.items ?? []).filter(
        (ad) => !ad.endsAt || Date.parse(ad.endsAt) > serverNow,
      );
}

export function HomeAdSlot({
  items,
  placement,
  height,
}: {
  items: PublicHomeAd[];
  placement: HomeAdPlacement;
  height: number;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState({ key: "", index: 0 });
  const ads = items.filter((item) => item.placement === placement);
  const key = ads.map((ad) => ad.id).join(",");
  if (!ads.length) return null;
  const position = selection.key === key ? selection.index % ads.length : 0;
  const ad = ads[position]!;
  const href = homeAdHref(ad);
  const hero = placement === "hero";
  return (
    <View testID={`home-ads-${placement}`} style={{ height, width: "100%" }}>
      <Pressable
        accessibilityRole={href ? "button" : "image"}
        accessibilityLabel={`广告：${ad.title}${ad.subtitle ? `，${ad.subtitle}` : ""}`}
        disabled={!href}
        testID={`home-ad-${ad.id}`}
        onPress={() => {
          if (href) router.push(href as Href);
        }}
        style={({ pressed }) => ({
          ...imageCardEdge(hero ? 20 : 13),
          height: "100%",
          overflow: "hidden",
          opacity: pressed ? 0.85 : 1,
          backgroundColor: "rgba(255,255,255,0.3)",
        })}
      >
        <Image
          source={resolveHomeAdImageUrl(ad.imageUrl, API_BASE)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="none"
        />
        <LinearGradient
          colors={imageTitleWashColors}
          style={StyleSheet.absoluteFill}
        />
        <WhiteEdgeWash radius={hero ? 20 : 13} />
        <View
          style={{
            position: "absolute",
            left: hero ? 14 : 10,
            right: ads.length > 1 ? (hero ? 94 : 50) : 10,
            bottom: hero ? 14 : 5,
          }}
        >
          <View
            style={{
              ...imageTextBubbleCompact,
              alignSelf: "flex-start",
              maxWidth: "100%",
            }}
          >
            {hero && (
              <Text style={{ color: imageTitleMuted, fontSize: 8 }}>广告</Text>
            )}
            <Text
              numberOfLines={1}
              style={{
                color: imageTitleInk,
                fontFamily: displayFont,
                fontWeight: "900",
                fontSize: hero ? 19 : 12,
              }}
            >
              {hero ? ad.title : `广告 · ${ad.title}`}
            </Text>
            {ad.subtitle ? (
              <Text
                numberOfLines={1}
                style={{ color: imageTitleInk, fontSize: hero ? 11 : 8 }}
              >
                {ad.subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      {ads.length > 1 && (
        <View
          style={{
            position: "absolute",
            right: 6,
            bottom: hero ? 8 : (height - 30) / 2,
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            backgroundColor: "rgba(255,255,255,0.92)",
            borderRadius: 16,
            padding: 2,
          }}
        >
          {hero && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="上一条广告"
              hitSlop={6}
              style={{
                width: 24,
                height: 30,
                alignItems: "center",
                justifyContent: "center",
              }}
              onPress={() =>
                setSelection((s) => ({
                  key,
                  index:
                    ((s.key === key ? s.index : 0) - 1 + ads.length) %
                    ads.length,
                }))
              }
            >
              <Text style={{ fontSize: 19 }}>‹</Text>
            </Pressable>
          )}
          {hero && (
            <Text
              testID={`home-ad-position-${placement}`}
              style={{ fontSize: 9 }}
            >
              {position + 1}/{ads.length}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下一条广告"
            accessibilityHint={`当前第 ${position + 1} 条，共 ${ads.length} 条`}
            hitSlop={6}
            style={{
              width: 30,
              height: 30,
              alignItems: "center",
              justifyContent: "center",
            }}
            onPress={() =>
              setSelection((s) => ({
                key,
                index: ((s.key === key ? s.index : 0) + 1) % ads.length,
              }))
            }
          >
            <Text style={{ fontSize: 19 }}>›</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
