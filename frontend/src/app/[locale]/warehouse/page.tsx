"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

export default function WarehousePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/warehouse");
  }, [router]);

  return null;
}
