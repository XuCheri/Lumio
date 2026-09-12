import { Pressable, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import type { flowInputChoices, FlowInputSetting } from "@lumio/shared";
import { E } from "./theme";

export function FlowInputs({
  choices,
  disabled,
  onChange,
}: {
  choices: ReturnType<typeof flowInputChoices>;
  disabled: boolean;
  onChange: (setting: FlowInputSetting) => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: E.text, fontSize: 14, fontWeight: "800" }}>
        套用时可替换的内容
      </Text>
      <Text style={{ color: E.muted, fontSize: 12, lineHeight: 18 }}>
        目标图始终可替换。关闭下方替换开关可保留固定署名或图案；必填项需要使用者填写自己的内容。
      </Text>
      {choices.map((choice) => {
        const { layerId, enabled, label, required } = choice;
        const change = (patch: Partial<FlowInputSetting>) =>
          onChange({ layerId, enabled, label, required, ...patch });
        return (
          <View
            key={layerId}
            testID={`flow-input-${layerId}`}
            style={{
              padding: 12,
              gap: 10,
              backgroundColor: E.chip,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: E.text, fontSize: 13, fontWeight: "700" }}>
              {choice.layerName} · {choice.kind === "text" ? "文字" : "图片"}
            </Text>
            {choice.sample ? (
              <Text style={{ color: E.muted, fontSize: 12 }} numberOfLines={2}>
                当前内容：{choice.sample}
              </Text>
            ) : null}
            {choice.imageUri ? (
              <Image
                source={{ uri: choice.imageUri }}
                style={{ width: 64, height: 48 }}
                contentFit="contain"
                accessibilityLabel={`${choice.layerName}当前图片`}
              />
            ) : null}
            <Pressable
              accessibilityRole="checkbox"
              aria-checked={enabled}
              accessibilityLabel={`允许替换 ${choice.layerName}`}
              accessibilityState={{ checked: enabled, disabled }}
              disabled={disabled}
              onPress={() => change({ enabled: !enabled })}
              style={{ paddingVertical: 6 }}
            >
              <Text style={{ color: E.text }}>
                {enabled ? "☑" : "□"} 允许替换
              </Text>
            </Pressable>
            {enabled ? (
              <>
                <TextInput
                  accessibilityLabel={`替换项名称 ${choice.layerName}`}
                  value={label}
                  onChangeText={(value) => change({ label: value })}
                  editable={!disabled}
                  maxLength={100}
                  placeholder="例如：你的署名、你的 LOGO"
                  placeholderTextColor={E.muted}
                  style={{
                    color: E.text,
                    borderWidth: 1,
                    borderColor: E.border,
                    padding: 10,
                    borderRadius: 8,
                  }}
                />
                <Pressable
                  accessibilityRole="checkbox"
                  aria-checked={required}
                  accessibilityLabel={`必须填写 ${choice.layerName}`}
                  accessibilityState={{ checked: required, disabled }}
                  disabled={disabled}
                  onPress={() => change({ required: !required })}
                  style={{ paddingVertical: 6 }}
                >
                  <Text style={{ color: E.text }}>
                    {required ? "☑" : "□"} 必须填写
                  </Text>
                </Pressable>
                <Text style={{ color: E.muted, fontSize: 12 }}>
                  {required
                    ? "套用时必须提供新内容，不使用示例作为默认值。"
                    : "不替换时保留当前内容。"}
                </Text>
              </>
            ) : (
              <Text style={{ color: E.muted, fontSize: 12 }}>
                固定保留在流程中。
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}
