// Starting text for the Notes / Terms box on a quote; edited per quote.
// Payment, cancellation and reprint wording follows the published terms at
// printwolves.com/terms, which is authoritative. Change both together.
export interface QuoteTermsFor {
  pickup: boolean
  delivery: boolean
  validDays: number
}

const READY = 'We will let you know when your order is ready to collect from our store.'
const COURIER = 'Delivery dates are estimates and may change due to courier delays.'

export function defaultQuoteTerms({ pickup, delivery, validDays }: QuoteTermsFor): string {
  const received = pickup && delivery ? 'delivery or pickup' : pickup ? 'pickup' : 'delivery'
  return [
    ...(validDays > 0 ? [`This quote is valid for ${validDays} ${validDays === 1 ? 'day' : 'days'} from the date above.`] : []),
    'Production begins after payment is confirmed.',
    'You can cancel for a full refund before production starts. No refund is possible once production has started.',
    'Slight variations in colour and surface finish, including visible layer lines, are normal in 3D printing.',
    `If a print is defective because of an error on our side, we will reprint it free. Please send photos to support@printwolves.com within 48 hours of ${received}.`,
    ...(delivery || !pickup ? [COURIER] : []),
    ...(pickup ? [pickup && delivery ? READY.replace('We will', 'For pickup, we will') : READY] : []),
  ].map((line, i) => `${i + 1}. ${line}`).join('\n')
}
