export const INDIAN_STATES_AND_UTS=[
 'Andhra Pradesh',
 'Arunachal Pradesh',
 'Assam',
 'Bihar',
 'Chhattisgarh',
 'Goa',
 'Gujarat',
 'Haryana',
 'Himachal Pradesh',
 'Jharkhand',
 'Karnataka',
 'Kerala',
 'Madhya Pradesh',
 'Maharashtra',
 'Manipur',
 'Meghalaya',
 'Mizoram',
 'Nagaland',
 'Odisha',
 'Punjab',
 'Rajasthan',
 'Sikkim',
 'Tamil Nadu',
 'Telangana',
 'Tripura',
 'Uttar Pradesh',
 'Uttarakhand',
 'West Bengal',
 'Andaman and Nicobar Islands',
 'Chandigarh',
 'Dadra and Nagar Haveli and Daman and Diu',
 'Delhi',
 'Jammu and Kashmir',
 'Ladakh',
 'Lakshadweep',
 'Puducherry'
] as const

export type IndianState=(typeof INDIAN_STATES_AND_UTS)[number]

export const ST_COURIER_STATES=['Tamil Nadu','Karnataka','Kerala'] as const satisfies readonly IndianState[]

export const isIndianState=(value:unknown):value is IndianState=>INDIAN_STATES_AND_UTS.some(state=>state===value)
export const isStCourierAvailableInState=(state:unknown):boolean=>ST_COURIER_STATES.some(availableState=>availableState===state)
