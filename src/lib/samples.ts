/** Example messages for trying the app. All names, numbers and links are made up. */
export interface Sample {
  id: string;
  label: string;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'parcel',
    label: 'Parcel fee',
    text: 'Postal Service: your parcel is on hold due to an unpaid £1.99 redelivery fee. Pay within 24 hours or it will be returned to sender: https://postal-redeliver.top/pay?ref=GB8821&u=7741',
  },
  {
    id: 'hi-mum',
    label: '"Hi Mum"',
    text: "Hi Mum, it's me. I dropped my phone in the bath so this is my new number, can you save it? I need a favour, I have to pay a bill today and my banking app is locked on the new phone. Can you send £640 to this account? Sort code 20-45-77, account 43819920, name Daniel Kerr. I'll pay you back tomorrow, don't tell Dad yet x",
  },
  {
    id: 'job',
    label: 'Job offer',
    text: "Hello! I'm Ava from TalentBridge recruiting. We reviewed your profile and you are selected for a remote data-entry role. Earn $350 per day, no interview, no experience needed. To start, message me on Telegram @hr_ava_jobs and pay a $49 onboarding fee for your training kit.",
  },
  {
    id: 'invoice',
    label: 'Changed bank details',
    text: 'Hi James,\n\nPlease note our banking details have changed following our annual audit. Kindly use the new account below for invoice INV-20931, due Friday:\n\nIBAN GB33 BUKB 2020 1555 5555 55\n\nKind regards,\nMartin Hale\nAccounts, Northline Supplies',
  },
  {
    id: 'lease',
    label: 'Pressure to sign',
    text: "Hey, we've got three other people interested in the flat so I need a decision tonight. Just sign the standard form I sent and transfer the £1,200 holding deposit. Honestly no need for a lawyer, everyone signs the same thing. If you wait until tomorrow I can't guarantee it.",
  },
  {
    id: 'bank',
    label: 'Bank alert',
    text: "Security alert: unusual sign-in detected on your account. We have temporarily locked it and our fraud team will call you shortly. Keep this confidential. To unlock it, reply with the verification code we just sent to your phone.",
  },
  {
    id: 'safe',
    label: 'Ordinary message',
    text: 'Hey! Running about 10 mins late, traffic on the bridge is awful. Grab us a table by the window if you can? See you soon - Priya',
  },
];
