import { createContext } from 'react'

export type AdminToastType='success'|'error'|'warning'|'info'
export type AdminToastContextValue={notify:(type:AdminToastType,description:string,title?:string)=>void}

export const AdminToastContext=createContext<AdminToastContextValue|null>(null)
