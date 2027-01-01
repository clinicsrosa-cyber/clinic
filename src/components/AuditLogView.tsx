import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatArabicDateTime } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';

export function AuditLogView() {
  const { session, auditLog, branches, activeBranchId } = useItqan();
  const canView = session ? getRoleMeta(session.role).canViewAuditLog : false;
  const isSysAdmin = session?.role === 'system_admin';
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLog.filter((l) => {
      if (!isSysAdmin && l.branchId !== activeBranchId) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
      );
    });
  }, [auditLog, isSysAdmin, activeBranchId, search]);

  if (!canView) {
    return (
      <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-16 text-center">
        <Lock className="mx-auto h-6 w-6 text-[#8896AA]" />
        <h1 className="mt-3 text-base font-semibold text-[#0B3F3A]">سجل العمليات للإدارة فقط</h1>
        <p className="mt-1 text-xs text-[#4E615C]">
          متاح لمدير النظام ومدير الفرع فقط للمراجعة والتدقيق.
        </p>
      </div>
    );
  }

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">سجل العمليات</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            سجل غير قابل للتعديل أو الحذف ({rows.length} حدث).
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث في الأحداث أو الموظف..."
          className="h-10 w-full max-w-xs rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
        />
      </div>

      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E2E7DC] bg-[#F8F9F4] text-right text-xs font-medium text-[#4E615C]">
                <th className="px-4 py-3">الوقت</th>
                <th className="px-4 py-3">المنفّذ</th>
                <th className="px-4 py-3">الإجراء</th>
                <th className="px-4 py-3">الفرع</th>
                <th className="px-4 py-3">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5]">
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-xs text-[#4E615C] whitespace-nowrap tabular-nums">
                    {formatArabicDateTime(l.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0B3F3A]">{l.actorName}</div>
                    <div className="text-[#8896AA]">{getRoleMeta(l.actorRole).label}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#4E615C] tabular-nums" dir="ltr">
                    {l.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#4E615C] whitespace-nowrap">
                    {branchName(l.branchId)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#0B3F3A]">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
