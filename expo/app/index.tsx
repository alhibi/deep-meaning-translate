import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  type TextStyle,
} from "react-native";
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToast, useToastClearance } from "@/components/ui/Toast";
import { success, tick } from "@/lib/haptics";
import { copyText, loadDraft, loadHistory, requestReadings, saveDraft, saveHistory } from "@/lib/lab";
import { readable } from "@/lib/layout";
import {
  addEntry,
  FAILURE_TEXT,
  findEntry,
  LANG_LABEL,
  MAX_TEXT,
  setEntryTone,
  TONE_LABEL,
  TONES,
  type Entry,
  type FailureKind,
  type Lang,
  type Tone,
} from "@/lib/readings";
import { symbolProps } from "@/lib/symbols";
import { hairline, radius, useAppColorScheme, useThemeColors, washes } from "@/lib/theme";

const other = (lang: Lang): Lang => (lang === "ar" ? "de" : "ar");

/** Text runs in the direction of its own language, whatever the phone's language is. */
const flow = (lang: Lang): TextStyle =>
  lang === "ar" ? { textAlign: "right", writingDirection: "rtl" } : { textAlign: "left", writingDirection: "ltr" };
const ui = flow("ar");

// Sentences to start from. They are only the person's side: every reading comes from a real request.
const STARTERS: Record<Lang, { to: string; text: string }[]> = {
  ar: [
    { to: "لصاحب البيت", text: "التدفئة معطّلة من ثلاثة أيام، ممكن حدا يجي يصلّحها هالأسبوع؟" },
    { to: "لزميل في العمل", text: "ما رح أقدر أخلّص التقرير قبل الخميس، بدي يوم زيادة." },
    { to: "لصديق", text: "آسف ما قدرت أجي مبارح، نعوّضها آخر الأسبوع؟" },
  ],
  de: [
    { to: "لصاحب البيت", text: "Die Heizung ist seit drei Tagen kaputt. Kann diese Woche jemand vorbeikommen?" },
    { to: "لزميل في العمل", text: "Ich schaffe den Bericht nicht bis Donnerstag, ich brauche einen Tag mehr." },
    { to: "لصديق", text: "Tut mir leid, dass ich gestern nicht kommen konnte. Holen wir es am Wochenende nach?" },
  ],
};

export default function Lab() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const scheme = useAppColorScheme();
  const wash = washes[scheme];
  // The chosen swatch is lifted off the strip: a low, close shadow of the ink in light, none in the dark.
  const lift = scheme === "light" ? `0 5px 12px ${colors.foreground}33` : undefined;
  const toast = useToast();
  const list = useRef<FlatList<Entry>>(null);
  const request = useRef<AbortController | null>(null);
  const picked = useRef(false);

  const [source, setSource] = useState<Lang>("ar");
  const [text, setText] = useState("");
  const [tone, setTone] = useState<Tone>("natural");
  const [history, setHistory] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FailureKind | null>(null);
  const target = other(source);

  // A sentence already read is answered from the phone, with no request.
  const shown = useMemo(() => findEntry(history, text, source, target), [history, text, source, target]);
  const activeTone = shown?.tone ?? tone;
  const reading = shown?.readings.find((item) => item.tone === activeTone);
  const clean = text.trim();

  useEffect(() => {
    let alive = true;
    Promise.all([loadHistory(), loadDraft()]).then(([kept, draft]) => {
      if (!alive) return;
      setHistory(kept);
      if (draft) {
        setText(draft.text);
        setSource(draft.source);
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (loaded) saveHistory(history);
  }, [history, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => saveDraft({ text, source }), 400);
    return () => clearTimeout(timer);
  }, [text, source, loaded]);

  // Leaving the app must not cost the last words typed: write the sentence at once, without the pause.
  const draft = useRef({ text, source });
  draft.current = { text, source };
  useEffect(() => {
    if (!loaded) return;
    const watch = AppState.addEventListener("change", (state) => {
      if (state !== "active") saveDraft(draft.current);
    });
    return () => watch.remove();
  }, [loaded]);

  // The reading soaks from one wash into the next.
  const depth = useSharedValue(TONES.indexOf(activeTone));
  useEffect(() => {
    depth.value = withTiming(TONES.indexOf(activeTone), { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [activeTone, depth]);
  const fills = useMemo(() => TONES.map((item) => wash[item].fill), [wash]);
  const soak = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(depth.value, [0, 1, 2, 3], fills) }), [fills]);

  const run = useCallback(
    async (sentence: string, from: Lang) => {
      const value = sentence.trim();
      if (!value || busy) return;
      Keyboard.dismiss();
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      setFailure(null);
      const answer = await requestReadings(value, from, other(from), controller.signal);
      if (controller.signal.aborted) return;
      setBusy(false);
      if (!answer.ok) {
        setFailure(answer.kind);
        return;
      }
      const entry: Entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: Date.now(),
        source: from,
        target: other(from),
        text: value,
        readings: answer.readings,
        closest: answer.closest,
        // Unless the person already chose a tone, open on the one nearest to what they wrote.
        tone: picked.current ? tone : answer.closest,
      };
      picked.current = false;
      success();
      setHistory((items) => addEntry(items, entry));
    },
    [busy, tone],
  );

  const chooseTone = (next: Tone) => {
    if (next === activeTone) return;
    tick();
    picked.current = true;
    setTone(next);
    if (shown) setHistory((items) => setEntryTone(items, shown.id, next));
  };

  const swap = () => {
    tick();
    setFailure(null);
    setSource(target);
  };

  const edit = (value: string) => {
    setText(value);
    if (failure) setFailure(null);
  };

  const copy = async () => {
    if (!reading) return;
    const done = await copyText(reading.text);
    if (done) success();
    toast.show({
      message: done ? `نُسخت بالنبرة ال${TONE_LABEL[activeTone]}ة` : "النسخ غير متاح على هذا الهاتف الآن",
      symbol: done ? "checkmark" : "exclamationmark.triangle",
    });
  };

  const open = (entry: Entry) => {
    tick();
    setFailure(null);
    setSource(entry.source);
    setText(entry.text);
    setTone(entry.tone);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const remove = (entry: Entry) => {
    const before = history;
    setHistory((items) => items.filter((item) => item.id !== entry.id));
    toast.show({ message: "حُذفت الجملة", action: { label: "تراجع", onPress: () => setHistory(before) } });
  };

  const BAR = 64;
  useToastClearance(BAR);
  const canRun = clean.length > 0 && !busy;
  const band = wash[activeTone];

  const header = (
    <View>
      <View style={readable} className="px-margin">
        <View className="flex-row-reverse items-center justify-between">
          <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 28, lineHeight: 40, fontWeight: "700" }}>
            صدى
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`من ${LANG_LABEL[source]} إلى ${LANG_LABEL[target]}. بدّل الاتجاه`}
            onPress={swap}
            className="min-h-[44px] flex-row-reverse items-center gap-stack rounded-control bg-secondary px-inset active:opacity-70"
          >
            <Text className="text-foreground" style={{ fontSize: 15, lineHeight: 22, fontWeight: "600" }}>
              {LANG_LABEL[source]}
            </Text>
            <SymbolView {...symbolProps("arrow.left")} size={16} tintColor={colors.mutedForeground} />
            <Text className="text-foreground" style={{ fontSize: 15, lineHeight: 22, fontWeight: "600" }}>
              {LANG_LABEL[target]}
            </Text>
          </Pressable>
        </View>

        <View className="mt-group" style={{ flexDirection: source === "ar" ? "row" : "row-reverse" }}>
          {clean.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="امسح الجملة"
              onPress={() => edit("")}
              className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
              style={source === "ar" ? { marginLeft: -12 } : { marginRight: -12 }}
            >
              <SymbolView {...symbolProps("xmark")} size={18} tintColor={colors.mutedForeground} />
            </Pressable>
          ) : undefined}
          <TextInput
            value={text}
            onChangeText={edit}
            multiline
            maxLength={MAX_TEXT}
            placeholder={source === "ar" ? "اكتب ما تريد قوله…" : "Schreib, was du sagen willst…"}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="الجملة التي تريد قولها"
            className="flex-1 text-foreground"
            style={[{ fontSize: 22, lineHeight: 34, minHeight: 102, padding: 0, textAlignVertical: "top" }, flow(source)]}
          />
        </View>
        {text.length >= MAX_TEXT - 100 ? (
          <Text className="text-muted-foreground" style={[{ fontSize: 15, lineHeight: 22 }, ui]}>
            {text.length} / {MAX_TEXT}
          </Text>
        ) : undefined}

        {/* One strip of ink in four dilutions; the tone in use rises out of it. */}
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="النبرة"
          className="mt-item flex-row-reverse items-center"
          style={{ height: 68 }}
        >
          {TONES.map((item, index) => {
            const selected = item === activeTone;
            const edge = radius.control;
            return (
              <Pressable
                key={item}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={TONE_LABEL[item]}
                onPress={() => chooseTone(item)}
                className="flex-1 items-center justify-center active:opacity-80"
                style={[
                  { backgroundColor: wash[item].fill, height: selected ? 68 : 52, zIndex: selected ? 1 : 0 },
                  selected
                    ? { borderRadius: edge, borderWidth: 2, borderColor: colors.foreground, boxShadow: lift }
                    : {
                        borderTopRightRadius: index === 0 ? edge : 0,
                        borderBottomRightRadius: index === 0 ? edge : 0,
                        borderTopLeftRadius: index === TONES.length - 1 ? edge : 0,
                        borderBottomLeftRadius: index === TONES.length - 1 ? edge : 0,
                      },
                ]}
              >
                <Text style={{ color: wash[item].ink, fontSize: 15, lineHeight: 22, fontWeight: selected ? "700" : "500" }}>
                  {TONE_LABEL[item]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="h-group" />
      {reading && shown ? (
        <Animated.View style={soak}>
          <View style={readable} className="px-margin py-group">
            {shown.closest === activeTone ? (
              <Text style={[{ color: band.sub, fontSize: 15, lineHeight: 22, marginBottom: 8 }, ui]}>الأقرب لما كتبت</Text>
            ) : undefined}
            <Text
              selectable
              accessibilityLabel={`${TONE_LABEL[activeTone]}: ${reading.text}`}
              style={[{ color: band.ink, fontSize: 28, lineHeight: 42, fontWeight: "600" }, flow(shown.target)]}
            >
              {reading.text}
            </Text>
            <Text style={[{ color: band.sub, fontSize: 15, lineHeight: 22, marginTop: 32 }, ui]}>هكذا ستُفهم</Text>
            <Text selectable style={[{ color: band.ink, fontSize: 17, lineHeight: 28, marginTop: 4 }, flow(shown.source)]}>
              {reading.back}
            </Text>
            <Text style={[{ color: band.sub, fontSize: 15, lineHeight: 24, marginTop: 12 }, ui]}>{reading.shift}</Text>
          </View>
        </Animated.View>
      ) : busy ? (
        <Animated.View
          style={soak}
          accessibilityLabel="نصوغ جملتك بأربع نبرات"
          accessibilityRole="progressbar"
        >
          <View style={readable} className="gap-item px-margin py-group">
            {[1, 0.82, 0.56].map((width) => (
              <View
                key={width}
                style={{
                  height: 24,
                  borderRadius: 8,
                  width: `${width * 100}%`,
                  alignSelf: target === "ar" ? "flex-end" : "flex-start",
                  backgroundColor: band.ink,
                  opacity: 0.14,
                }}
              />
            ))}
            <Text style={[{ color: band.sub, fontSize: 15, lineHeight: 22, marginTop: 20 }, ui]}>نصوغها بأربع نبرات…</Text>
          </View>
        </Animated.View>
      ) : failure ? (
        <View className="bg-secondary px-margin py-group">
          <View style={readable} className="gap-inset">
            <Text className="text-foreground" style={[{ fontSize: 17, lineHeight: 28 }, ui]}>
              {FAILURE_TEXT[failure]}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => run(text, source)}
              className="min-h-[44px] items-center justify-center self-end rounded-control bg-primary/15 px-inset active:bg-primary/20"
            >
              <Text className="text-primary" style={{ fontSize: 17, lineHeight: 24, fontWeight: "600" }}>
                أعد المحاولة
              </Text>
            </Pressable>
          </View>
        </View>
      ) : clean.length === 0 ? (
        <View style={readable} className="px-margin">
          <Text className="text-muted-foreground" style={[{ fontSize: 15, lineHeight: 22, marginBottom: 4 }, ui]}>
            أو ابدأ من موقف
          </Text>
          {STARTERS[source].map((starter, index) => (
            <Pressable
              key={starter.text}
              accessibilityRole="button"
              accessibilityLabel={`${starter.to}: ${starter.text}`}
              onPress={() => {
                setText(starter.text);
                run(starter.text, source);
              }}
              className="min-h-[64px] justify-center py-item active:opacity-60"
              style={index > 0 ? { borderTopWidth: hairline, borderTopColor: colors.border } : undefined}
            >
              <Text className="text-muted-foreground" style={[{ fontSize: 15, lineHeight: 22 }, ui]}>
                {starter.to}
              </Text>
              <Text className="text-foreground" style={[{ fontSize: 17, lineHeight: 28 }, flow(source)]}>
                {starter.text}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : undefined}

      {history.length > 0 ? (
        <View style={readable} className="mt-pause px-margin">
          <Text accessibilityRole="header" className="text-foreground" style={[{ fontSize: 22, lineHeight: 32, fontWeight: "700", marginBottom: 4 }, ui]}>
            جمل سابقة
          </Text>
        </View>
      ) : undefined}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <FlatList
        ref={list}
        data={history}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={
          loaded ? (
            <View style={readable} className="mt-pause px-margin">
              <Text className="text-muted-foreground" style={[{ fontSize: 15, lineHeight: 22 }, ui]}>
                ما تصوغه يبقى هنا، على هاتفك فقط.
              </Text>
            </View>
          ) : undefined
        }
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 32 }}
        renderItem={({ item, index }) => {
          const kept = item.readings.find((r) => r.tone === item.tone);
          return (
            <View style={readable} className="px-margin">
              <View
                className="flex-row-reverse items-center gap-item"
                style={index > 0 ? { borderTopWidth: hairline, borderTopColor: colors.border } : undefined}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.text}. بالنبرة ال${TONE_LABEL[item.tone]}ة`}
                  onPress={() => open(item)}
                  className="min-h-[72px] flex-1 flex-row-reverse items-center gap-item py-item active:opacity-60"
                >
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      backgroundColor: wash[item.tone].fill,
                      borderWidth: hairline,
                      borderColor: colors.border,
                    }}
                  />
                  <View className="flex-1">
                    <Text numberOfLines={2} className="text-foreground" style={[{ fontSize: 17, lineHeight: 28 }, flow(item.source)]}>
                      {item.text}
                    </Text>
                    <Text numberOfLines={1} className="text-muted-foreground" style={[{ fontSize: 15, lineHeight: 24 }, flow(item.target)]}>
                      {kept?.text}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`احذف: ${item.text}`}
                  onPress={() => remove(item)}
                  className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
                >
                  <SymbolView {...symbolProps("trash")} size={18} tintColor={colors.mutedForeground} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <View className="bg-background px-margin pt-item" style={{ paddingBottom: insets.bottom + 12 }}>
        <View style={readable}>
          {reading ? (
            <Pressable
              accessibilityRole="button"
              onPress={copy}
              className="min-h-[52px] flex-row-reverse items-center justify-center gap-stack rounded-control bg-primary active:bg-primary/90"
            >
              <SymbolView {...symbolProps("doc.on.doc")} size={18} tintColor={colors.primaryForeground} />
              <Text className="text-primary-foreground" style={{ fontSize: 17, lineHeight: 24, fontWeight: "600" }}>
                انسخ الصياغة ال{TONE_LABEL[activeTone]}ة
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canRun, busy }}
              disabled={!canRun}
              onPress={() => run(text, source)}
              className={
                canRun
                  ? "min-h-[52px] flex-row-reverse items-center justify-center gap-stack rounded-control bg-primary active:bg-primary/90"
                  : "min-h-[52px] flex-row-reverse items-center justify-center gap-stack rounded-control bg-secondary"
              }
            >
              {busy ? <ActivityIndicator color={colors.mutedForeground} /> : undefined}
              <Text
                className={canRun ? "text-primary-foreground" : "text-muted-foreground"}
                style={{ fontSize: 17, lineHeight: 24, fontWeight: "600" }}
              >
                {busy ? "نصوغها…" : "اسمع وقعها بأربع نبرات"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
