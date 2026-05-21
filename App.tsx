import * as Crypto from 'expo-crypto';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { captureRef } from 'react-native-view-shot';

type Receipt = {
  id: string;
  marketName: string;
  cnpj: string;
  amount: string;
  date: string;
  hash: string;
  payload: string;
};

const initialDate = new Date().toISOString().slice(0, 10);

function onlyDigits(value: string) {
  return value.replace(/\D/g, '');
}

function formatCnpj(value: string) {
  const digits = onlyDigits(value).slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function normalizeAmount(value: string) {
  return value.replace(/[^\d,.]/g, '').replace(',', '.');
}

function formatCurrency(value: string) {
  const numericValue = Number(normalizeAmount(value));

  if (Number.isNaN(numericValue) || numericValue <= 0) {
    return 'R$ 0,00';
  }

  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(numericValue);
}

function compactHash(hash: string) {
  if (!hash) {
    return '';
  }

  return `${hash.slice(0, 12)}...${hash.slice(-10)}`;
}

async function sha256(payload: string) {
  if (Platform.OS === 'web' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);

    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, payload);
}

function buildPayload(marketName: string, cnpj: string, amount: string, date: string) {
  return JSON.stringify({
    mercado: marketName.trim(),
    cnpj: onlyDigits(cnpj),
    valor: Number(normalizeAmount(amount)).toFixed(2),
    data: date,
    algoritmo: 'SHA-256',
    versao: 1,
  });
}

export default function App() {
  const [marketName, setMarketName] = useState('Mercado Sol Nascente');
  const [cnpj, setCnpj] = useState('12.345.678/0001-90');
  const [amount, setAmount] = useState('150,00');
  const [date, setDate] = useState(initialDate);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const receiptRef = useRef<View>(null);

  const canGenerate = useMemo(() => {
    return (
      marketName.trim().length > 2 &&
      onlyDigits(cnpj).length === 14 &&
      Number(normalizeAmount(amount)) > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(date)
    );
  }, [amount, cnpj, date, marketName]);

  async function handleGenerate() {
    if (!canGenerate) {
      Alert.alert('Dados incompletos', 'Preencha mercado, CNPJ, valor e data antes de gerar o recibo.');
      return;
    }

    setIsGenerating(true);

    try {
      const payload = buildPayload(marketName, cnpj, amount, date);
      const hash = await sha256(payload);
      const nextReceipt: Receipt = {
        id: `${Date.now()}`,
        marketName: marketName.trim(),
        cnpj: formatCnpj(cnpj),
        amount: formatCurrency(amount),
        date,
        hash,
        payload,
      };

      setReceipt(nextReceipt);
      setHistory((current) => [nextReceipt, ...current].slice(0, 4));
    } catch (error) {
      Alert.alert('Falha ao gerar hash', 'Não foi possível assinar o recibo agora.');
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSave() {
    if (!receipt || !receiptRef.current) {
      return;
    }

    if (Platform.OS === 'web') {
      const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `recibo-${receipt.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
      return;
    }

    setIsSaving(true);

    try {
      const MediaLibrary = await import('expo-media-library');
      const permission = await MediaLibrary.requestPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permissao necessaria', 'Autorize o acesso a galeria para salvar o comprovante.');
        return;
      }

      const uri = await captureRef(receiptRef, {
        format: 'png',
        quality: 1,
      });

      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('Comprovante salvo', 'A imagem do recibo autenticado foi salva na galeria.');
    } catch (error) {
      Alert.alert('Falha ao salvar', 'Nao foi possivel salvar o comprovante digital.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.select({ ios: 'padding', android: undefined })}
        style={styles.keyboardAvoidingView}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View>
              <Text style={styles.kicker}>Recibo Criptografico Imutavel</Text>
              <Text style={styles.title}>Rastro do Bem</Text>
            </View>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>SHA-256</Text>
            </View>
          </View>

          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Gerar novo recibo</Text>

            <Text style={styles.label}>Nome do estabelecimento</Text>
            <TextInput
              onChangeText={setMarketName}
              placeholder="Ex.: Mercado Sol Nascente"
              placeholderTextColor="#7d8d94"
              style={styles.input}
              value={marketName}
            />

            <Text style={styles.label}>CNPJ</Text>
            <TextInput
              keyboardType="number-pad"
              maxLength={18}
              onChangeText={(value) => setCnpj(formatCnpj(value))}
              placeholder="00.000.000/0000-00"
              placeholderTextColor="#7d8d94"
              style={styles.input}
              value={cnpj}
            />

            <View style={styles.row}>
              <View style={styles.rowItem}>
                <Text style={styles.label}>Data da compra</Text>
                <TextInput
                  onChangeText={setDate}
                  placeholder="AAAA-MM-DD"
                  placeholderTextColor="#7d8d94"
                  style={styles.input}
                  value={date}
                />
              </View>
              <View style={styles.rowItem}>
                <Text style={styles.label}>Valor</Text>
                <TextInput
                  keyboardType="decimal-pad"
                  onChangeText={setAmount}
                  placeholder="0,00"
                  placeholderTextColor="#7d8d94"
                  style={styles.input}
                  value={amount}
                />
              </View>
            </View>

            <Pressable
              disabled={!canGenerate || isGenerating}
              onPress={handleGenerate}
              style={({ pressed }) => [
                styles.primaryButton,
                (!canGenerate || isGenerating) && styles.disabledButton,
                pressed && styles.pressedButton,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {isGenerating ? 'Gerando autenticidade...' : 'Criar recibo autentico'}
              </Text>
            </Pressable>
          </View>

          {receipt ? (
            <View style={styles.receiptOuter}>
              <View ref={receiptRef} collapsable={false} style={styles.receiptCard}>
                <View style={styles.receiptHeader}>
                  <View>
                    <Text style={styles.receiptKicker}>Comprovante digital</Text>
                    <Text style={styles.receiptTitle}>{receipt.marketName}</Text>
                  </View>
                  <Text style={styles.receiptAmount}>{receipt.amount}</Text>
                </View>

                <View style={styles.hashBand}>
                  <View style={styles.hashMark}>
                    <Text style={styles.hashMarkText}>#</Text>
                  </View>
                  <View style={styles.hashTextGroup}>
                    <Text style={styles.hashLabel}>Hash SHA-256</Text>
                    <Text selectable style={styles.hashValue}>
                      {compactHash(receipt.hash)}
                    </Text>
                  </View>
                </View>

                <View style={styles.qrArea}>
                  <QRCode
                    backgroundColor="#ffffff"
                    color="#123b44"
                    ecl="M"
                    size={164}
                    value={receipt.hash}
                  />
                </View>

                <View style={styles.receiptMeta}>
                  <Text style={styles.metaText}>CNPJ: {receipt.cnpj}</Text>
                  <Text style={styles.metaText}>Data: {receipt.date}</Text>
                  <Text style={styles.metaText}>ID: {receipt.id}</Text>
                </View>
              </View>

              <Pressable
                disabled={isSaving}
                onPress={handleSave}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  isSaving && styles.disabledButton,
                  pressed && styles.pressedButton,
                ]}
              >
                <Text style={styles.secondaryButtonText}>
                  {isSaving ? 'Salvando...' : 'Salvar comprovante digital'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Pronto para autenticar</Text>
              <Text style={styles.emptyText}>
                O QR Code sera criado a partir do valor, data e CNPJ. Qualquer alteracao nesses dados gera outro hash.
              </Text>
            </View>
          )}

          {history.length > 0 ? (
            <View style={styles.history}>
              <Text style={styles.sectionTitle}>Ultimos registros</Text>
              {history.map((item) => (
                <Pressable key={item.id} onPress={() => setReceipt(item)} style={styles.historyItem}>
                  <View>
                    <Text style={styles.historyName}>{item.marketName}</Text>
                    <Text style={styles.historyHash}>{compactHash(item.hash)}</Text>
                  </View>
                  <Text style={styles.historyAmount}>{item.amount}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0e333a',
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  content: {
    gap: 18,
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  kicker: {
    color: '#9bd8cc',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0,
    textTransform: 'uppercase',
  },
  title: {
    color: '#f6fbf9',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 0,
    marginTop: 4,
  },
  badge: {
    backgroundColor: '#d6f36f',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  badgeText: {
    color: '#14333a',
    fontSize: 12,
    fontWeight: '900',
  },
  panel: {
    backgroundColor: '#f6fbf9',
    borderRadius: 8,
    padding: 18,
  },
  sectionTitle: {
    color: '#153f47',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 14,
  },
  label: {
    color: '#46636a',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    marginTop: 10,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: '#ffffff',
    borderColor: '#d7e4e2',
    borderRadius: 8,
    borderWidth: 1,
    color: '#123b44',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  rowItem: {
    flex: 1,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#167c89',
    borderRadius: 8,
    marginTop: 18,
    minHeight: 52,
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  disabledButton: {
    opacity: 0.55,
  },
  pressedButton: {
    transform: [{ scale: 0.99 }],
  },
  receiptOuter: {
    gap: 12,
  },
  receiptCard: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    overflow: 'hidden',
    padding: 18,
  },
  receiptHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  receiptKicker: {
    color: '#5d7b81',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  receiptTitle: {
    color: '#123b44',
    flexShrink: 1,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  receiptAmount: {
    color: '#167c89',
    fontSize: 20,
    fontWeight: '900',
  },
  hashBand: {
    alignItems: 'center',
    backgroundColor: '#e9f6f3',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
    padding: 12,
  },
  hashMark: {
    alignItems: 'center',
    backgroundColor: '#d6f36f',
    borderRadius: 8,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  hashMarkText: {
    color: '#123b44',
    fontSize: 24,
    fontWeight: '900',
  },
  hashTextGroup: {
    flex: 1,
  },
  hashLabel: {
    color: '#46636a',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  hashValue: {
    color: '#123b44',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  qrArea: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    marginTop: 18,
    paddingVertical: 8,
  },
  receiptMeta: {
    borderTopColor: '#e2eeec',
    borderTopWidth: 1,
    gap: 4,
    marginTop: 14,
    paddingTop: 12,
  },
  metaText: {
    color: '#46636a',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#d6f36f',
    borderRadius: 8,
    minHeight: 50,
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: '#123b44',
    fontSize: 14,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  emptyState: {
    backgroundColor: '#123b44',
    borderColor: '#265660',
    borderRadius: 8,
    borderWidth: 1,
    padding: 18,
  },
  emptyTitle: {
    color: '#f6fbf9',
    fontSize: 18,
    fontWeight: '900',
  },
  emptyText: {
    color: '#b5cfcb',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
  },
  history: {
    backgroundColor: '#f6fbf9',
    borderRadius: 8,
    padding: 18,
  },
  historyItem: {
    alignItems: 'center',
    borderTopColor: '#d7e4e2',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  historyName: {
    color: '#123b44',
    fontSize: 15,
    fontWeight: '800',
  },
  historyHash: {
    color: '#5d7b81',
    fontSize: 12,
    marginTop: 2,
  },
  historyAmount: {
    color: '#167c89',
    fontSize: 15,
    fontWeight: '900',
  },
});
