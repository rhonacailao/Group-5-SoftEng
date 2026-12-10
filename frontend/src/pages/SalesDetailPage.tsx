// frontend/src/pages/sales/SalesDetailPage.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { salesDetailService } from "../lib/salesDetail.service";
import type {
  ProductOption,
  SaleHeader,
  SaleLine,
  SaleLineFormValues,
  SaleTotals,
} from "../lib/salesDetail.types";
import SalesHeaderCard from "../components/SalesHeaderCard";
import LineItemsTable from "../components/LineItemsTable";
import LineItemFormModal from "../components/LineItemFormModal";

interface Props {
  /** Passed down from your auth context. */
  role: "Superadmin" | "Admin" | "User";
}

export default function SalesDetailPage({ role }: Props) {
  const { transNo = "" } = useParams<{ transNo: string }>();
  const showAudit = role === "Admin" || role === "Superadmin";

  const [header, setHeader] = useState<SaleHeader | null>(null);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [editing, setEditing] = useState<SaleLine | null>(null);

  const load = useCallback(async () => {
    if (!transNo) return;
    setLoading(true);
    setError(null);
    try {
      const [h, l, p] = await Promise.all([
        salesDetailService.getHeader(transNo),
        salesDetailService.listLines(transNo),
        salesDetailService.productOptions(transNo),
      ]);
      setHeader(h);
      setLines(l);
      setProducts(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [transNo]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Derived totals — computed here, never read from a stored column. */
  const totals: SaleTotals = useMemo(() => {
    const active = lines.filter((l) => l.status === "Active");
    return {
      subtotal: active.reduce((s, l) => s + l.lineTotal, 0),
      lineCount: active.length,
      itemCount: active.reduce((s, l) => s + l.quantity, 0),
    };
  }, [lines]);

  const usedProductCodes = useMemo(() => lines.map((l) => l.prodCode), [lines]);

  const openAdd = () => {
    setModalMode("add");
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (l: SaleLine) => {
    setModalMode("edit");
    setEditing(l);
    setModalOpen(true);
  };

  const submit = async (values: SaleLineFormValues) => {
    if (modalMode === "add") {
      await salesDetailService.addLine(transNo, values);
    } else if (editing) {
      await salesDetailService.updateLine(transNo, editing.prodCode, {
        quantity: values.quantity,
      });
    }
    await load();
  };

  const remove = async (l: SaleLine) => {
    if (
      !confirm(
        `Remove ${l.description} from this sale? It can be restored later.`,
      )
    )
      return;
    await salesDetailService.deleteLine(transNo, l.prodCode);
    await load();
  };

  const restore = async (l: SaleLine) => {
    await salesDetailService.restoreLine(transNo, l.prodCode);
    await load();
  };

  if (loading) {
    return <div className="p-10 text-center text-slate-500">Loading sale…</div>;
  }
  if (error || !header) {
    return (
      <div className="p-10">
        <div className="rounded-md bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error ?? "Sale not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <SalesHeaderCard header={header} totals={totals} showAudit={showAudit} />

      <LineItemsTable
        lines={lines}
        showAudit={showAudit}
        onAdd={openAdd}
        onEdit={openEdit}
        onDelete={remove}
        onRestore={restore}
      />

      <LineItemFormModal
        open={modalOpen}
        mode={modalMode}
        initial={editing}
        products={products}
        usedProductCodes={usedProductCodes}
        onClose={() => setModalOpen(false)}
        onSubmit={submit}
      />
    </div>
  );
}
