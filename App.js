import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

const STORAGE_KEY = 'subs_ledger_v1';

const CUR = {
  USD: '$',
  EUR: '€',
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
  TRY: '₺',
};

const NAMES = {
  USD: 'دولار',
  EUR: 'يورو',
  SAR: 'ريال',
  AED: 'درهم',
  KWD: 'دينار',
  TRY: 'ليرة',
};

const DEFAULT_RATES = {
  USD: 1,
  EUR: 0.92,
  SAR: 3.75,
  AED: 3.67,
  KWD: 0.31,
  TRY: 35,
};

const ACCENT = '#1F5C4A';
const BG = '#F6F4EF';
const INK = '#1D2220';
const MUTED = '#666E6A';
const LINE = '#DDD8CE';
const DANGER = '#B83A2D';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function fmt(amount, cur) {
  const n = Number(amount || 0);
  const sym = CUR[cur] || cur;
  return `${Number.isInteger(n) ? n : n.toFixed(2)} ${sym}`;
}

function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T09:00:00`);
  if (Number.isNaN(base.getTime())) return new Date();
  base.setDate(base.getDate() + days);
  return base;
}

function daysUntil(dateStr) {
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 999;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function nextDateStr(dateStr, cycle) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (cycle === 'y') {
    d.setFullYear(d.getFullYear() + 1);
  } else {
    d.setMonth(d.getMonth() + 1);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function App() {
  const [subs, setSubs] = useState([]);
  const [rates, setRates] = useState(DEFAULT_RATES);
  const [showRates, setShowRates] = useState(false);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [cur, setCur] = useState('USD');
  const [cycle, setCycle] = useState('m');
  const [nextDate, setNextDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });
  const [people, setPeople] = useState('1');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed.subs)) setSubs(parsed.subs);
          if (parsed.rates) setRates({ ...DEFAULT_RATES, ...parsed.rates });
        }
      } catch {}

      try {
        await Notifications.requestPermissionsAsync();
      } catch {}
    })();
  }, []);

  async function saveState(nextSubs, nextRates = rates) {
    setSubs(nextSubs);
    setRates(nextRates);
    try {
      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ subs: nextSubs, rates: nextRates })
      );
    } catch {}
  }

  async function scheduleReminder(item) {
    try {
      const triggerDate = addDays(item.nextDate, -2);
      if (triggerDate.getTime() <= Date.now() + 5000) return;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'تذكير اشتراك',
          body: `اشتراك ${item.name} رح يتجدد خلال يومين (${item.nextDate}).`,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate },
      });
    } catch {}
  }

  async function addSub() {
    const cleanName = name.trim();
    const cleanPrice = parseFloat(String(price).replace(',', '.'));
    const cleanPeople = Math.max(1, parseInt(people, 10) || 1);

    if (!cleanName || Number.isNaN(cleanPrice) || cleanPrice <= 0) {
      Alert.alert('تنبيه', 'اكتب اسم الاشتراك وسعر صحيح أكبر من صفر.');
      return;
    }

    const item = {
      id: String(Date.now()),
      name: cleanName,
      price: cleanPrice,
      cur,
      cycle,
      nextDate: nextDate.trim() || '2026-12-31',
      people: cleanPeople,
    };

    const updated = [item, ...subs];
    await saveState(updated);
    await scheduleReminder(item);

    setName('');
    setPrice('');
    setPeople('1');
  }

  async function removeSub(id) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    const updated = subs.filter((s) => s.id !== id);
    setConfirmDeleteId(null);
    await saveState(updated);
  }

  async function renewSub(item) {
    const updated = subs.map((s) =>
      s.id === item.id ? { ...s, nextDate: nextDateStr(s.nextDate, s.cycle) } : s
    );
    await saveState(updated);
  }

  const monthlyUsd = useMemo(() => {
    return subs.reduce((sum, s) => {
      const rate = rates[s.cur] || 1;
      const share = (s.price / Math.max(1, s.people || 1)) / rate;
      const monthly = s.cycle === 'y' ? share / 12 : share;
      return sum + monthly;
    }, 0);
  }, [subs, rates]);

  return (
    <SafeAreaView style={st.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={st.wrap}>
          <Text style={st.title}>دفتر الاشتراكات</Text>

          <View style={st.summary}>
            <Text style={st.sumLabel}>حصتك الشهرية من كل الاشتراكات</Text>
            <Text style={st.sumValue}>{monthlyUsd.toFixed(2)} $</Text>
            <Text style={st.sumSub}>يعني {(monthlyUsd * 12).toFixed(2)} $ بالسنة</Text>
          </View>

          <View style={st.card}>
            <Text style={st.sec}>إضافة اشتراك</Text>

            <Text style={st.lbl}>اسم الاشتراك</Text>
            <TextInput
              style={st.inp}
              placeholder="مثلاً: نتفلكس"
              value={name}
              onChangeText={setName}
            />

            <Text style={st.lbl}>السعر</Text>
            <TextInput
              style={st.inp}
              placeholder="0"
              keyboardType="decimal-pad"
              value={price}
              onChangeText={setPrice}
            />

            <Text style={st.lbl}>العملة</Text>
            <View style={st.rowR}>
              {Object.keys(CUR).map((code) => (
                <TouchableOpacity
                  key={code}
                  style={[st.chip, cur === code && st.chipOn]}
                  onPress={() => setCur(code)}
                >
                  <Text style={[st.chipT, cur === code && { color: '#fff' }]}>
                    {NAMES[code]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={st.lbl}>التجديد</Text>
            <View style={st.rowR}>
              <TouchableOpacity
                style={[st.chip, cycle === 'm' && st.chipOn]}
                onPress={() => setCycle('m')}
              >
                <Text style={[st.chipT, cycle === 'm' && { color: '#fff' }]}>شهري</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[st.chip, cycle === 'y' && st.chipOn]}
                onPress={() => setCycle('y')}
              >
                <Text style={[st.chipT, cycle === 'y' && { color: '#fff' }]}>سنوي</Text>
              </TouchableOpacity>
            </View>

            <Text style={st.lbl}>تاريخ التجديد القادم (سنة-شهر-يوم)</Text>
            <TextInput
              style={st.inp}
              value={nextDate}
              onChangeText={setNextDate}
              placeholder="2026-12-31"
            />

            <Text style={st.lbl}>عدد المشتركين بالدفع (مع نفسك)</Text>
            <TextInput
              style={st.inp}
              keyboardType="number-pad"
              value={people}
              onChangeText={setPeople}
            />

            <TouchableOpacity style={st.primary} onPress={addSub}>
              <Text style={st.primaryT}>حفظ الاشتراك</Text>
            </TouchableOpacity>
          </View>

          {subs.length === 0 ? (
            <Text style={st.empty}>ما في اشتراكات لسا. أضف أول اشتراك من الأعلى.</Text>
          ) : (
            subs.map((s) => {
              const d = daysUntil(s.nextDate);
              const share = s.price / Math.max(1, s.people || 1);
              return (
                <View key={s.id} style={st.item}>
                  <View style={st.top}>
                    <Text style={st.name}>{s.name}</Text>
                    <Text style={st.price}>{fmt(s.price, s.cur)}</Text>
                  </View>
                  <Text style={st.meta}>
                    {s.cycle === 'y' ? 'سنوي' : 'شهري'}
                    {s.people > 1 ? ` • حصتك ${fmt(share, s.cur)} من ${s.people}` : ''}
                  </Text>
                  <Text style={[st.meta, d <= 3 && { color: DANGER, fontWeight: '700' }]}>
                    التجديد: {s.nextDate} ({d >= 0 ? `بعد ${d} يوم` : `متأخر ${Math.abs(d)} يوم`})
                  </Text>

                  <View style={st.rowR}>
                    <TouchableOpacity style={st.btn} onPress={() => renewSub(s)}>
                      <Text style={st.btnT}>تم التجديد</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={st.btn} onPress={() => removeSub(s.id)}>
                      <Text style={[st.btnT, { color: DANGER }]}>
                        {confirmDeleteId === s.id ? 'اضغط مرة ثانية للتأكيد' : 'حذف'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}

          <TouchableOpacity style={st.panelBtn} onPress={() => setShowRates(!showRates)}>
            <Text style={st.panelBtnT}>
              أسعار الصرف (عدلها حسب السوق) {showRates ? '▲' : '▼'}
            </Text>
          </TouchableOpacity>

          {showRates && (
            <View style={st.panel}>
              {Object.keys(CUR)
                .filter((c) => c !== 'USD')
                .map((c) => (
                  <View key={c} style={st.rateRow}>
                    <Text style={st.lbl}>{NAMES[c]} مقابل دولار واحد</Text>
                    <TextInput
                      style={st.inp}
                      keyboardType="decimal-pad"
                      defaultValue={String(rates[c])}
                      onEndEditing={(e) => {
                        const v = parseFloat(String(e.nativeEvent.text).replace(',', '.'));
                        if (v > 0) saveState(subs, { ...rates, [c]: v });
                      }}
                    />
                  </View>
                ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  wrap: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '800', color: INK, textAlign: 'right', marginBottom: 12 },
  summary: {
    backgroundColor: ACCENT,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
  },
  sumLabel: { color: '#E8F2EE', fontSize: 13, textAlign: 'right' },
  sumValue: { color: '#fff', fontSize: 32, fontWeight: '800', textAlign: 'right', marginTop: 4 },
  sumSub: { color: '#DCEBE5', fontSize: 13, textAlign: 'right', marginTop: 2 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    marginBottom: 14,
  },
  sec: { fontSize: 18, fontWeight: '800', color: INK, textAlign: 'right', marginBottom: 6 },
  lbl: { fontSize: 13, color: MUTED, textAlign: 'right', marginTop: 10, marginBottom: 4 },
  inp: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 8,
    paddingHorizontal: 10,
    minHeight: 44,
    color: INK,
    backgroundColor: '#FAF9F6',
    textAlign: 'right',
  },
  rowR: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipT: { color: INK, fontSize: 13, fontWeight: '700' },
  primary: {
    backgroundColor: ACCENT,
    borderRadius: 8,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
  },
  primaryT: { color: '#fff', fontWeight: '800', fontSize: 16 },
  empty: { textAlign: 'center', color: MUTED, marginVertical: 14 },
  item: {
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    padding: 12,
    marginBottom: 10,
  },
  top: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontSize: 17, fontWeight: '800', color: INK },
  price: { fontSize: 16, fontWeight: '700', color: ACCENT },
  meta: { fontSize: 13, color: MUTED, textAlign: 'right', marginTop: 4 },
  btn: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FAF9F6',
  },
  btnT: { fontSize: 13, fontWeight: '700', color: INK },
  panelBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    padding: 14,
    marginTop: 8,
  },
  panelBtnT: { fontWeight: '800', color: INK, textAlign: 'right' },
  panel: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
  },
  rateRow: { marginBottom: 6 },
});
