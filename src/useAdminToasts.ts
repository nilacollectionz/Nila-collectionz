import { useContext } from 'react'
import { AdminToastContext } from './admin-toast-context'

export function useAdminToasts(){
 const context=useContext(AdminToastContext)
 if(!context)throw new Error('Admin toast provider is missing')
 return context
}
