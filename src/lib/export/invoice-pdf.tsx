import React from 'react';
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from '@react-pdf/renderer';

export interface InvoicePdfLine {
  description: string;
  quantity?: number;
  grossPaise?: number;
  discountPaise?: number;
  amountPaise: number;
}

export interface InvoicePdfInput {
  number: string;
  financialYear: string;
  issuedAt: string;
  currency: string;
  isTest: boolean;
  subtotalPaise: number;
  discountPaise: number;
  gstPaise: number;
  totalPaise: number;
  sellerDetails: {
    legalName?: string;
    website?: string;
    address?: string;
    gstin?: string;
    gstRegistered?: boolean;
    gstRatePercent?: number;
  };
  buyerSnapshot: {
    name?: string;
    email?: string;
  };
  lineItems: InvoicePdfLine[];
}

function inr(paise: number): string {
  const val = Math.max(0, Math.round(paise)) / 100;
  return `Rs. ${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: 'Helvetica', color: '#0F172A' },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: '#1D4ED8', paddingBottom: 14 },
  brand: { fontSize: 18, fontWeight: 'bold', color: '#1D4ED8' },
  muted: { color: '#475569', fontSize: 9, marginTop: 3 },
  invoiceTitle: { fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  testBanner: { marginTop: 12, backgroundColor: '#FEF3C7', color: '#92400E', padding: 8, fontSize: 10, fontWeight: 'bold', textAlign: 'center' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  sectionLabel: { fontSize: 9, color: '#64748B', marginBottom: 4, textTransform: 'uppercase' },
  tableHeader: { flexDirection: 'row', backgroundColor: '#F1F5F9', paddingVertical: 7, paddingHorizontal: 8, marginTop: 22, fontWeight: 'bold' },
  row: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: '#E2E8F0' },
  colDesc: { flex: 5 },
  colQty: { flex: 1, textAlign: 'center' },
  colAmt: { flex: 2.5, textAlign: 'right' },
  totalsWrap: { marginTop: 14, alignSelf: 'flex-end', width: '48%' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  grandRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1.5, borderTopColor: '#0F172A', marginTop: 4, paddingTop: 6, fontSize: 12, fontWeight: 'bold' },
  footer: { marginTop: 36, fontSize: 8.5, color: '#475569', lineHeight: 1.5 },
});

export async function buildInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const sellerName = input.sellerDetails.legalName || 'QueensGuard.tech';
  const gstShown = input.sellerDetails.gstRegistered === true && Boolean(input.sellerDetails.gstin?.trim());
  const issued = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(input.issuedAt));

  const doc = (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View>
            <Text style={s.brand}>QueensGuard.tech</Text>
            <Text style={s.muted}>{sellerName}</Text>
            {input.sellerDetails.website ? <Text style={s.muted}>{input.sellerDetails.website}</Text> : null}
            {input.sellerDetails.address ? <Text style={s.muted}>{input.sellerDetails.address}</Text> : null}
            {gstShown ? <Text style={s.muted}>GSTIN: {input.sellerDetails.gstin}</Text> : null}
          </View>
          <View>
            <Text style={s.invoiceTitle}>TAX INVOICE</Text>
            <Text style={s.muted}>Invoice no: {input.number}</Text>
            <Text style={s.muted}>Financial year: {input.financialYear}</Text>
            <Text style={s.muted}>Issue date: {issued} (IST)</Text>
          </View>
        </View>

        {input.isTest ? (
          <View style={s.testBanner}>
            <Text>TEST PAYMENT RECEIPT — SIMULATED TRANSACTION, NO REAL MONEY COLLECTED</Text>
          </View>
        ) : null}

        <View style={s.metaRow}>
          <View>
            <Text style={s.sectionLabel}>Billed to</Text>
            <Text>{input.buyerSnapshot.name || 'Customer'}</Text>
            {input.buyerSnapshot.email ? <Text style={s.muted}>{input.buyerSnapshot.email}</Text> : null}
          </View>
          <View>
            <Text style={s.sectionLabel}>Currency</Text>
            <Text>{input.currency}</Text>
          </View>
        </View>

        <View style={s.tableHeader}>
          <Text style={s.colDesc}>Description</Text>
          <Text style={s.colQty}>Qty</Text>
          <Text style={s.colAmt}>Amount</Text>
        </View>
        {input.lineItems.map((li, idx) => (
          <View key={idx} style={s.row} wrap={false}>
            <Text style={s.colDesc}>{li.description}</Text>
            <Text style={s.colQty}>{li.quantity ?? 1}</Text>
            <Text style={s.colAmt}>{inr(li.amountPaise)}</Text>
          </View>
        ))}

        <View style={s.totalsWrap}>
          <View style={s.totalRow}>
            <Text>Subtotal</Text>
            <Text>{inr(input.subtotalPaise)}</Text>
          </View>
          {input.discountPaise > 0 ? (
            <View style={s.totalRow}>
              <Text>Discount</Text>
              <Text>- {inr(input.discountPaise)}</Text>
            </View>
          ) : null}
          {gstShown || input.gstPaise > 0 ? (
            <View style={s.totalRow}>
              <Text>GST{input.sellerDetails.gstRatePercent ? ` (${input.sellerDetails.gstRatePercent}%)` : ''}</Text>
              <Text>{inr(input.gstPaise)}</Text>
            </View>
          ) : null}
          <View style={s.grandRow}>
            <Text>Total paid</Text>
            <Text>{inr(input.totalPaise)}</Text>
          </View>
        </View>

        <View style={s.footer}>
          <Text>{gstShown ? 'GSTIN shown above as registered. All amounts in INR.' : 'QueensGuard.tech is not registered for GST as of this invoice date, so no GST is charged or shown.'}</Text>
          <Text>Digital product/service invoice generated electronically by QueensGuard Resume AI. Refund terms are on https://resume.queensguard.tech/refunds.</Text>
          {input.isTest ? <Text>Marked is_test = true in our payment database. This document does not represent a real charge.</Text> : null}
        </View>
      </Page>
    </Document>
  );
  const out = await renderToBuffer(doc);
  return Buffer.from(out);
}
