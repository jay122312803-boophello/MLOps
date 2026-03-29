import React, { createContext, useContext, useState } from 'react'

interface AuthContextType {
  user: any;
}

const AuthContext = createContext<AuthContextType>({ user: { name: 'Admin', role: '评估平台管理员' } })

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user] = useState({ name: 'Admin', role: '评估平台管理员' })
  return <AuthContext.Provider value={{ user }}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
