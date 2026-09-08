"use client";
import { createContext, useContext } from "react";
import type { AdminProfile } from "@lumio/shared";
export const AdminProfileContext = createContext<AdminProfile | null>(null);
export const useAdminProfile = () => useContext(AdminProfileContext);
