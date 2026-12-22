import { formatPaiseInr } from '@/lib/billing/pricing';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';

export interface FaqItem {
  question: string;
  answer: string;
  category: 'Pricing & payments' | 'AI & truth' | 'Privacy & account' | 'Formats & ATS' | 'Refunds & cancel';
}

interface PlanForFaq {
  code: string;
  name: string;
  price_paise: number;
  kind: string;
  duration_days: number | null;
  billing_interval?: string | null;
}

/** FAQ copy with prices interpolated ONLY from DB plan rows passed by the server page. */
export function buildFaqItems(plans: PlanForFaq[], gstRegistered: boolean): FaqItem[] {
  const priceOf = (code: string) => {
    const p = plans.find((x) => x.code === code);
    return p ? formatPaiseInr(p.price_paise) : 'the price shown live on our Pricing page';
  };
  const premiumPrice = priceOf('premium_download');
  const proM = priceOf('pro_monthly');
  const proA = priceOf('pro_annual');

  return [
    {
      question: 'Is QueensGuard really free to start? What can I download for free?',
      answer: 'Yes. You can start as a guest without signing up, edit your resume manually as much as you want, run deterministic ATS checks, and download a clean PDF for free on the free basic layout. Free accounts get 1 active cloud resume, 3 free ATS templates and 15 light AI credits (one-time, not a monthly trick). Guests start with 5 light credits and move to 15 lifetime free credits once they convert to an account — never more than 15.',
      category: 'Pricing & payments',
    },
    {
      question: `What do the paid plans unlock? (${premiumPrice}, ${proM}, ${proA})`,
      answer: `Live plan prices come straight from our database: Premium Resume Download is ${premiumPrice} for lifetime styled PDF, Pro template and DOCX downloads of ONE chosen resume (plus the 30-day account extras listed on its card, and 1 resume limit). Pro Monthly is ${proM} and Pro Annual is ${proA} on their respective access periods with up to 25 active resumes and monthly credits. Always read the live card on /pricing for exact credit counts and renewal terms.`,
      category: 'Pricing & payments',
    },
    {
      question: 'Do subscriptions auto-renew? What if AutoPay is not enabled?',
      answer: 'When Razorpay AutoPay subscriptions are configured and approved for a plan, cancelling keeps your access until the current period end and stops further charges. Where AutoPay is not enabled (for example, while Razorpay plan IDs are not configured, or on our local test setup), the same plan is sold transparently as a NON-RENEWING fixed-term pass (30 days or 1 year depending on the plan) — it NEVER auto-debits, and the exact pass length is printed beside the Buy button.',
      category: 'Pricing & payments',
    },
    {
      question: 'Do you charge GST?',
      answer: gstRegistered
        ? 'GST settings in our billing configuration currently have gstRegistered=true. Check the live price label on Pricing — taxes are only ever shown as itemised GST when our registered GSTIN is configured in our seller settings.'
        : 'No. Our operator is currently NOT GST-registered (`gstRegistered=false` in billing settings), so no GST is added to prices and invoices do not show GST amounts or fake GSTIN numbers. The price you see is the final price.',
      category: 'Pricing & payments',
    },
    {
      question: 'How does cancelling work? How many clicks?',
      answer: 'Two clicks on the Billing page (/app/billing): click “Cancel subscription”, then click “Confirm cancel”. Fixed-term passes never renew anyway so they expire automatically. For AutoPay subscriptions, your access stays active until `current_period_end` even after you cancel.',
      category: 'Refunds & cancel',
    },
    {
      question: 'What is your exact refund policy?',
      answer: 'Our code (`decideRefundEligibility` in payment policy) applies one consistent rule set: full refund within 7 days of payment capture if nothing from that purchase was downloaded; duplicate charges are refunded automatically in full regardless of downloads; technical failure preventing export goes to an admin for manual review with a recorded reason. Downloading paid features from an order records the download on that order. Once a full refund is processed, entitlements from that refunded order are revoked. Failed or pending payments are not debited and do not need refunds. Read the full policy on /refunds.',
      category: 'Refunds & cancel',
    },
    {
      question: 'How do you stop AI from inventing experience, employers or numbers?',
      answer: 'We build a Fact Ledger from the employers, job titles, dates, degrees, skills, projects and metrics YOU typed. AI requests carry untrusted resume/job text inside delimited data blocks, and before any suggestion reaches your screen our `validateFactGrounding` code checks it for unsupported numbers, invented organisations, invented degrees, invented certificates or invented dates. Issues cause a corrective retry or a question back to you. Even then, YOU approve each diff and tick the accuracy attestation before downloading — AI reduces errors but cannot eliminate them.',
      category: 'AI & truth',
    },
    {
      question: 'Can you use AI without sending my resume to an AI provider? Do I have to consent?',
      answer: 'Yes to both — manual editing works with zero AI consent. Our manual editor, local browser saving, deterministic ATS score (`scoreResume`) and rule-based fact-locked cover letter builder do not send your data to an external AI company. Before your first AI call on a provider, a separate consent screen names the exact provider (e.g. Google Gemini, OpenAI or Anthropic), the data fields sent and that processing may happen outside India. You can withdraw AI consent anytime in Settings; marketing consent is kept separate and unticked by default.',
      category: 'AI & truth',
    },
    {
      question: 'Is live AI working right now on this website?',
      answer: 'It depends on whether the site operator configured external AI API keys (GEMINI_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY). Our interface displays the live status from `/api/account/status` (`liveProviderConnected`) and never labels rule-based local suggestions as third-party AI magic. When no external AI key is connected, fact-locked deterministic drafting and ATS scoring still work and are honestly labelled “Rule-based” or “local deterministic”.',
      category: 'AI & truth',
    },
    {
      question: 'What does an ATS score mean? Will it guarantee a shortlist?',
      answer: ATS_DISCLAIMER,
      category: 'Formats & ATS',
    },
    {
      question: 'Why do free PDFs use a specific layout? Can I get DOCX?',
      answer: 'Free PDF downloads use our clean free basic layout on the free templates (like ATS Classic) so a fresher can always send a clean resume without paying. Pro styled templates, premium styled PDF and editable DOCX downloads require the matching DB entitlement (`premium_pdf`, `premium_templates`, `docx_download`) — scoped to the lifetime resume you unlocked on the Premium Download plan, or your account during Pro access. Every download requires an explicit accuracy checkbox.',
      category: 'Formats & ATS',
    },
    {
      question: 'Can I upload my existing resume? What about scanned PDFs or Indic scripts?',
      answer: 'We accept real PDF and DOCX files up to 5 MB and 10 pages (checked by MIME, magic bytes and ZIP safety limits, never executing macros). Original uploads are deleted from storage after 24 hours. Scanned PDFs with no selectable text layer are rejected honestly with an instruction to paste text (OCR of scanned images is NOT part of MVP). Export and AI editing are verified for English at MVP — Hindi, Assamese and Bengali translation/PDF rendering are V2 after Indic font conjunct-shaping tests.',
      category: 'Formats & ATS',
    },
    {
      question: 'How long do you keep my data? How do I delete or download my data?',
      answer: 'Original upload files: 24 hours. Anonymous guest data: 30 days. Soft-deleted resumes: kept 7 days for undo, then purged (restorable from the dashboard before then). Soft-deleted accounts: 7-day undo window, then permanent purge of resumes/versions/cover letters/uploads/credits and deletion of the login. AI usage analytics metadata is kept up to 180 days; minimal invoice/payment ledger fields are kept as Indian tax law requires. Download your data anytime from Settings → Export my data (with password or sign-in in the last 10 minutes).',
      category: 'Privacy & account',
    },
    {
      question: 'What is the minimum age to use QueensGuard, and what is NOT part of MVP?',
      answer: 'Minimum age is 18+ (you confirm you are 18 or older on signup). Career tools like LinkedIn optimiser, interview prep, salary negotiation and resignation letters, Indic translation, international cards, referrals reward growth features (PRD marks [V2]), institutional college portals (/org) and public APIs are explicitly labelled V2 or post-MVP and are never part of what you are buying on MVP plan cards.',
      category: 'Privacy & account',
    },
  ];
}
