import { useState, type PropsWithChildren } from "react";
import { Image } from "expo-image";
import { ScrollView, Text, View } from "react-native";
import { FinanceButton, FinanceError } from "@/components/finance/ui";
import { useTokens, softCardEdge } from "@/theme/tokens";
import { API_BASE } from "@/lib/http";
import { assetPreviewUrl } from "@/lib/asset-library-state";

export function AssetPanel({ children }: PropsWithChildren) {
  const t = useTokens();
  return (
    <View
      style={{
        ...softCardEdge(20),
        padding: 16,
        gap: 10,
        backgroundColor: t.surfaceMuted,
      }}
    >
      {children}
    </View>
  );
}

export function AssetText({
  children,
  heading = false,
}: PropsWithChildren<{ heading?: boolean }>) {
  const t = useTokens();
  return (
    <Text
      accessibilityRole={heading ? "header" : undefined}
      style={{
        color: heading ? t.fg : t.fgMuted,
        fontSize: heading ? 17 : 13,
        fontWeight: heading ? "800" : "500",
        lineHeight: heading ? 24 : 21,
      }}
    >
      {children}
    </Text>
  );
}

export function ArtworkPreview({
  uri,
  title,
  testID,
}: {
  uri: string | null | undefined;
  title: string;
  testID: string;
}) {
  if (!uri) return <AssetText>暂无作品预览</AssetText>;
  return <PreviewImage key={uri} uri={uri} title={title} testID={testID} />;
}

function PreviewImage({
  uri,
  title,
  testID,
}: {
  uri: string;
  title: string;
  testID: string;
}) {
  const t = useTokens();
  const [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  return (
    <View style={{ gap: 8 }}>
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={{ color: t.fgMuted }}>
            作品预览读取失败
          </Text>
          <FinanceButton
            label="重新加载预览"
            onPress={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          />
        </>
      ) : (
        <Image
          key={`${uri}:${attempt}`}
          source={{ uri: assetPreviewUrl(uri, API_BASE)! }}
          accessibilityLabel={`${title}的作品预览`}
          testID={testID}
          onError={() => setFailed(true)}
          contentFit="contain"
          style={{
            width: "100%",
            aspectRatio: 1,
            borderRadius: 14,
            backgroundColor: t.surfaceMuted,
          }}
        />
      )}
    </View>
  );
}

export function AssetFilter({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <View style={{ gap: 7 }}>
      <AssetText>{title}</AssetText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {options.map((option) => (
            <FinanceButton
              key={option.value}
              label={option.label}
              accessibilityLabel={`${title}：${option.label}`}
              disabled={option.value === value}
              onPress={() => onChange(option.value)}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

type PageQuery = {
  isPending: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  error: Error | null;
  refresh: () => Promise<unknown>;
  fetchNextPage: () => Promise<unknown>;
};

export function AssetQueryStatus({
  query,
  noun,
}: {
  query: PageQuery;
  noun: string;
}) {
  return (
    <>
      {query.isPending ? <AssetText>正在读取{noun}…</AssetText> : null}
      <FinanceError
        error={query.error}
        label={
          query.isFetchNextPageError ? `重试加载更多${noun}` : `重新加载${noun}`
        }
        disabled={query.isFetching}
        onRetry={() =>
          void (query.isFetchNextPageError
            ? query.fetchNextPage()
            : query.refresh())
        }
      />
    </>
  );
}

export function AssetNextPage({
  query,
  noun,
  count,
}: {
  query: PageQuery;
  noun: string;
  count: number;
}) {
  return (
    <>
      {query.hasNextPage && !query.isFetchNextPageError ? (
        <FinanceButton
          label={
            query.isFetchingNextPage
              ? `正在加载更多${noun}…`
              : `加载更多${noun}`
          }
          disabled={query.isFetching}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
      {count > 0 && !query.hasNextPage && !query.error ? (
        <AssetText>已显示全部{noun}</AssetText>
      ) : null}
    </>
  );
}
