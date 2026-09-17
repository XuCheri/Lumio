import { Suspense } from "react";
import { WatermarkProducts } from "@/components/WatermarkProducts";
export default function Page() {
  return (
    <Suspense fallback={<p>正在读取商品筹备列表…</p>}>
      <WatermarkProducts />
    </Suspense>
  );
}
