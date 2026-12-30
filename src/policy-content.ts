export const POLICY_DEFINITIONS = [
  {
    id: 'privacy-policy',
    title: 'Privacy Policy',
    content: `## Our commitment
Nila Collectionz respects your privacy and is committed to protecting your personal information.

## Information we collect
When you browse our website or place an order, we may collect your name, mobile number, email address, billing and shipping addresses, PIN code, order and purchase information, payment transaction references, and technical information needed for website functionality and security.

## How we use your information
We use customer information to process and fulfil orders, arrange shipping and delivery, verify payments, provide customer support, handle refund, cancellation and exchange requests, prevent fraud, protect website security, and send necessary order-related notifications.

## Payment security
Online payments are processed through Razorpay when the payment service is enabled. Nila Collectionz does not store complete card numbers, CVV numbers, UPI PINs, or banking passwords. Payment-related information is handled through the authorised payment gateway.

## Information sharing
We may share information with authorised payment providers, courier partners, technology service providers, and government authorities when necessary to fulfil orders or comply with applicable legal obligations. Nila Collectionz does not sell customer personal information.

## Cookies and website storage
Our website may use cookies or local storage for shopping cart functionality, website preferences, security, and other essential services. We do not describe optional tracking or analytics here unless those technologies are implemented.

## Data security and retention
We use reasonable technical and organisational measures to protect customer information. Personal information is retained only as necessary for order fulfilment, customer support, business records, and applicable legal obligations.

## Customer rights and contact
Customers may contact our support team about personal information, correction requests, or other applicable privacy rights. Contact details are shown below.

## Policy updates
We may update this Privacy Policy when required. The current version and effective date are shown on this page.`,
  },
  {
    id: 'terms-and-conditions',
    title: 'Terms & Conditions',
    content: `## Welcome
Welcome to Nila Collectionz. By accessing our website or placing an order, you agree to these terms, subject to your rights under applicable law.

## Product information
We make reasonable efforts to display accurate product descriptions, saree designs, fabric details, colours, prices, and availability. Actual colours may vary slightly due to photography, lighting, and display settings. Material differences, defects, or incorrect products will be reviewed through our customer support process.

## Product availability
All products are subject to stock availability. If an ordered product becomes unavailable, our customer support team will contact you about an appropriate replacement or refund.

## Pricing and payments
- Product prices are displayed in Indian Rupees (INR).
- Applicable shipping charges and taxes, where relevant, are displayed before payment.
- Orders are subject to successful payment confirmation.
- Payments must be completed through the authorised payment options available on our website.

## Customer responsibilities
Please provide accurate personal details, delivery addresses, PIN codes, and contact information. You must not misuse the website, submit fraudulent orders, or attempt unauthorised access to website systems.

## Parcel opening evidence
We request a complete, continuous, and unedited video beginning before the sealed parcel is opened. It should show the shipping label, package condition, opening process, and product condition. This evidence helps us review damage, incorrect-product, and missing-item complaints. The absence of a video alone does not remove statutory rights or prevent review of other reliable evidence.

## Cancellations, refunds, and exchanges
Requests are handled under our Refund & Cancellation Policy and applicable consumer protection laws. Nothing in that policy limits statutory consumer rights.

## Intellectual property
The Nila Collectionz logo, original product photographs, website designs, branding, and original content may not be copied, reproduced, or commercially used without appropriate permission.

## Applicable law
These terms are governed by applicable Indian laws, including relevant consumer protection and e-commerce requirements. Nothing in these terms restricts statutory consumer rights.`,
  },
  {
    id: 'refund-and-cancellation-policy',
    title: 'Refund & Cancellation Policy',
    content: `## Our approach
We aim to deliver products in good condition and provide appropriate support when a genuine product-related issue occurs. Requests are reviewed fairly and in accordance with applicable consumer rights.

## Unboxing video
Please record a clear, continuous, and unedited video before opening the delivered parcel. Begin with the original sealed package and shipping label, show the package condition and opening process, and display the product and any reported issue. This evidence assists verification of damage, incorrect products, and missing items.

## Damaged, defective, incorrect, or incomplete products
Contact us through the support details below as soon as reasonably possible. Include your order ID, name and registered contact number, a description of the issue, clear photographs, and an unboxing video where available. Our team will review the available evidence and communicate an appropriate resolution.

Depending on the circumstances and applicable law, a resolution may include an exchange, replacement, full or partial refund, or another appropriate remedy.

## When an unboxing video is unavailable
If the parcel was opened without recording the original unboxing, other reliable evidence may be considered. A genuine complaint will not be automatically rejected solely because an unboxing video is unavailable. Each complaint is reviewed on its circumstances, evidence, and applicable statutory rights.

## Eligibility and product condition
Please retain original packaging, product tags and labels, order information, and available photographs or video. Products should remain unused, unwashed, and unaltered wherever reasonably possible. Requests based only on personal preference, change of mind, or minor colour variations caused solely by display settings are generally not accepted, except where applicable law requires otherwise.

## Order cancellation
Contact our support team to request cancellation before dispatch. A request received after dispatch may not be available for a change-of-mind purchase, subject always to applicable consumer rights. If Nila Collectionz cancels an order because of product unavailability or processing issues, an applicable refund will be initiated.

## Refund processing
Approved refunds are processed through the original payment method wherever possible. Payment gateway and bank credit times can vary. Any currently configured processing guidance is shown below; no fixed bank-credit date is guaranteed.

## Exchange processing
Exchanges depend on review of the reported issue and replacement availability. Our team will communicate return instructions, applicable shipping arrangements, and any configured processing guidance.

## Contact us
For damage complaints, exchange or refund requests, and cancellation enquiries, contact Nila Collectionz using the support details below. Please do not send payment credentials, card security codes, or UPI PINs.`,
  },
  {
    id: 'shipping-and-delivery-policy',
    title: 'Shipping & Delivery Policy',
    content: `## Delivery service
We aim to provide reliable delivery. Orders may be shipped through ST Courier or India Post. The shipping options available for a delivery location are shown during checkout.

## Shipping charges
Shipping charges are calculated using the selected courier, delivery location, PIN code, quantity, and the store's configured shipping rules. The final shipping amount is displayed before payment. The checkout total and configured shipping settings determine the applicable amount.

## Order processing
Orders are processed after successful payment confirmation and product availability verification. Processing can be affected by weekends, public holidays, stock availability, and operational circumstances. Any currently configured processing guidance is shown below.

## Delivery estimates
Delivery timing depends on the destination, selected courier, service availability, and logistics conditions. Any configured estimate shown below is indicative and is not a guaranteed delivery promise.

## Tracking information
After dispatch, available courier and tracking details are shared through the order-tracking or communication channels supported by the store.

## Delivery information
Please provide an accurate shipping address, PIN code, name, and contact number. If an incorrect address or unavailable recipient causes a delivery issue, contact our team to discuss available options.

## Parcel inspection
Please inspect the outside of the parcel on delivery. Before opening it, we request a continuous, unedited video showing the sealed parcel, shipping label, opening process, and product condition. Retain the packaging and contact support if a product is damaged or incorrect. A missing video alone does not remove statutory rights or prevent review of other reliable evidence.

## Delays
Courier operations, weather, public holidays, and circumstances outside our reasonable control may cause delays. Contact our team for assistance with a delayed or undelivered order.

## Customer support
For shipping, delivery, and tracking enquiries, contact us using the support details below.`,
  },
] as const

export type PolicyId = typeof POLICY_DEFINITIONS[number]['id']
export const POLICY_IDS: PolicyId[] = POLICY_DEFINITIONS.map(policy => policy.id)
export const POLICY_VERSION = 1
export const POLICY_EFFECTIVE_DATE = '2026-12-30'

export type PolicySupportSettings = {
  storeName: string
  supportPhone: string
  whatsappNumber: string
  contactEmail: string
  address: string
  supportMapUrl: string
  grievanceName: string
  grievanceEmail: string
  grievancePhone: string
  damageComplaintGuidance: string
  orderProcessingTimeline: string
  refundProcessingTimeline: string
  exchangeProcessingTimeline: string
  estimatedDeliveryTimeline: string
}

export const DEFAULT_POLICY_SUPPORT: PolicySupportSettings = {
  storeName: 'Nila Collectionz',
  supportPhone: '+91 63795 82789',
  whatsappNumber: '916379582789',
  contactEmail: 'nilacollection66@gmail.com',
  address: 'M.Vellalapatti, Manapacheri post, Melur taluk, Madurai 625103, Kottampatti to Natham road',
  supportMapUrl: 'https://maps.app.goo.gl/49m6Z93mPei3gBDUA?g_st=ac',
  grievanceName: '',
  grievanceEmail: '',
  grievancePhone: '',
  damageComplaintGuidance: 'Include your order ID, registered contact number, a description of the issue, clear photographs, and an unboxing video where available.',
  orderProcessingTimeline: '',
  refundProcessingTimeline: '',
  exchangeProcessingTimeline: '',
  estimatedDeliveryTimeline: '',
}
