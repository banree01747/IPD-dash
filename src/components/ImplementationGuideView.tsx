import { useState } from 'react';
import { BookOpen, Check, Copy, Database, Printer, ShieldCheck, Wrench } from 'lucide-react';

export function ImplementationGuideView() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copySnippet = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const mysqlGrantSql = `-- สร้างบัญชี Read-Only สำหรับระบบ IPD Dashboard บนเครื่อง HOSxP Slave / Replica
CREATE USER 'ipd_dashboard_ro'@'%' IDENTIFIED BY 'STRONG_PASSWORD_HERE';
GRANT SELECT (hn, an, ward, bedno, regdate, regtime, dchdate, dchtime)
  ON hos.ipt TO 'ipd_dashboard_ro'@'%';
GRANT SELECT (ward, name, bedcount)
  ON hos.ward TO 'ipd_dashboard_ro'@'%';
FLUSH PRIVILEGES;`;

  const envConfigSnippet = `HOSXP_DB_HOST=10.x.x.x
HOSXP_DB_PORT=3306
HOSXP_DB_USER=ipd_dashboard_ro
HOSXP_DB_PASSWORD=STRONG_PASSWORD_HERE
HOSXP_DB_NAME=hos
ADMIN_PASSCODE=CHANGE_TO_STRONG_ADMIN_PASSWORD
ALERT_WEBHOOK_URL=https://hooks.example.org/ipd-escalation
ALERT_WEBHOOK_SECRET=OPTIONAL_HMAC_SHA256_SECRET`;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-400">
            <BookOpen className="w-4 h-4" />
            <span>คู่มือการใช้งานและการติดตั้งจริง (Deployment & SOP Manual)</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            คู่มือการนำระบบ IPD Executive Operations Dashboard ไปใช้ในโรงพยาบาลดอนพุด
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ครอบคลุมขั้นตอนการเชื่อมต่อ HOSxP สำหรับฝ่าย IT, คิวเตียง ER/ส่งต่อ, โหมดแท็บเล็ตวอร์ด-แม่บ้าน, Webhook แจ้งเตือน และแผนสำรองข้อมูล
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer print:hidden"
        >
          <Printer className="w-4 h-4" />
          พิมพ์คู่มือ / บันทึก PDF
        </button>
      </section>

      {/* Step 1: IT & HOSxP Connection */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Database className="w-4 h-4 text-teal-800 dark:text-teal-400" />
          <span>ส่วนที่ 1: การเชื่อมต่อฐานข้อมูล HOSxP และ Webhook แจ้งเตือนอย่างปลอดภัย (สำหรับ IT)</span>
        </div>

        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            1. <strong>ใช้ฐานข้อมูล HOSxP Slave / Read-Replica:</strong> เพื่อไม่ให้กระทบประสิทธิภาพการทำงานของเครื่องหลัก HOSxP ห้องตรวจและหอผู้ป่วย แนะนำให้ชี้การเชื่อมต่อมาที่เครื่อง Slave หรือ Backup Replica ของโรงพยาบาล
          </p>
          <p>
            2. <strong>จำกัดสิทธิ์แบบ Column-Level Read-Only:</strong> สร้างบัญชีผู้ใช้ MySQL ที่มีสิทธิ์อ่านเฉพาะคอลัมน์ที่จำเป็นของตาราง <code className="font-mono-tabular text-slate-900 dark:text-slate-100">hos.ipt</code> โดย<strong>ไม่ต้องให้สิทธิ์</strong>อ่านตาราง <code className="font-mono-tabular text-slate-900 dark:text-slate-100">hos.patient</code> (ชื่อ-สกุล, เลขบัตร ปชช., ที่อยู่)
          </p>
          <p>
            3. <strong>แจ้งเตือนยกระดับผ่าน HTTPS Webhook (Zero-PII + Anti-SSRF):</strong> สามารถตั้งค่า <code className="font-mono-tabular text-slate-900 dark:text-slate-100">ALERT_WEBHOOK_URL</code> และ <code className="font-mono-tabular text-slate-900 dark:text-slate-100">ALERT_WEBHOOK_SECRET</code> หรือตั้งค่าในหน้าผู้ดูแลระบบ รองรับเฉพาะ HTTPS ปลายทางสาธารณะและลงนาม HMAC-SHA256
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium">คำสั่ง SQL สร้างสิทธิ์ Read-Only บน HOSxP MySQL</span>
            <button
              type="button"
              onClick={() => copySnippet('sql', mysqlGrantSql)}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer print:hidden"
            >
              {copiedId === 'sql' ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'sql' ? 'คัดลอกแล้ว' : 'คัดลอก SQL'}</span>
            </button>
          </div>
          <pre className="bg-slate-900 text-slate-100 p-4 rounded-md text-xs font-mono-tabular overflow-x-auto leading-relaxed">
            {mysqlGrantSql}
          </pre>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium">ตัวแปรสภาพแวดล้อมฝั่งเซิร์ฟเวอร์ (Environment Secrets)</span>
            <button
              type="button"
              onClick={() => copySnippet('env', envConfigSnippet)}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer print:hidden"
            >
              {copiedId === 'env' ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'env' ? 'คัดลอกแล้ว' : 'คัดลอก ENV'}</span>
            </button>
          </div>
          <pre className="bg-slate-900 text-slate-100 p-4 rounded-md text-xs font-mono-tabular overflow-x-auto leading-relaxed">
            {envConfigSnippet}
          </pre>
        </div>
      </section>

      {/* Step 2: Executive & Nursing Operations SOP */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Wrench className="w-4 h-4 text-teal-800 dark:text-teal-400" />
          <span>ส่วนที่ 2: แนวทางปฏิบัติงานประจำวัน (ผู้บริหาร · ER · แท็บเล็ตวอร์ด/แม่บ้าน)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-4">บทบาท / ช่วงเวลา</th>
                <th className="py-2.5 px-4">เมนูที่ใช้งาน</th>
                <th className="py-2.5 px-4">ขั้นตอนปฏิบัติและเกณฑ์ตัดสินใจ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs leading-relaxed">
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 align-top">
                  ผู้อำนวยการ / องค์กรแพทย์
                  <div className="font-normal text-slate-500 dark:text-slate-400">Morning Brief 08:30 น.</div>
                </td>
                <td className="py-3 px-4 text-teal-800 dark:text-teal-400 font-medium align-top">
                  ภาพรวมผู้บริหาร · ระยะเวลานอนและภาระงาน
                </td>
                <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                  ตรวจสอบ BOR% รวม, กรองตามแพทย์ผู้ดูแล (MD-XXXX) และสลับดูกราฟรับเข้า-จำหน่าย 24 ชม. แยกรายวอร์ด พร้อมโหมดเวรดึก (Dark Mode) สำหรับเวร 24 ชั่วโมง
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 align-top">
                  หัวหน้าเวร ER &amp; ประสานส่งต่อ
                  <div className="font-normal text-slate-500 dark:text-slate-400">เมื่อมีเคสแอดมิทจาก ER</div>
                </td>
                <td className="py-3 px-4 text-teal-800 dark:text-teal-400 font-medium align-top">
                  คิวเตียง ER และส่งต่อ · โหมดพยาบาลวอร์ด
                </td>
                <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                  ติดตามเวลารอเตียงเทียบ SLA ตามระดับคัดแยก หากวอร์ดเป้าหมายมีเตียงสะอาดพร้อมรับสามารถกดจัดสรรทันที หรือประสานส่งต่อ รพ.สระบุรี/รพ.พระพุทธบาท เมื่อเต็มเกณฑ์วิกฤต
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 align-top">
                  พนักงานเปล / ทีมแม่บ้าน / IC
                  <div className="font-normal text-slate-500 dark:text-slate-400">ทันทีหลังจำหน่ายผู้ป่วย</div>
                </td>
                <td className="py-3 px-4 text-teal-800 dark:text-teal-400 font-medium align-top">
                  โหมดแท็บเล็ตแม่บ้าน · ทำความสะอาดและ TAT เตียง
                </td>
                <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                  เปิดโหมดแท็บเล็ตปุ่มใหญ่เพื่อกด "เริ่มทำความสะอาด" และ "ยืนยันเตียงพร้อมใช้งาน" ด้วยนิ้วเดียว ควบคุม SLA เตียงทั่วไป ≤45 นาที และห้องแยกโรค ≤75 นาที
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Step 3: PDPA & Backup SOP */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          <span>ส่วนที่ 3: มาตรฐาน PDPA-by-Design และแผนสำรอง-กู้คืนข้อมูล (Backup & DR SOP)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">การคุ้มครองข้อมูลส่วนบุคคล (Zero PII)</div>
            <ul className="list-disc pl-4 space-y-1">
              <li>รหัส HN, AN และแพทย์จริงถูกแปลงเป็น <code className="font-mono-tabular">PT-XXXX</code>, <code className="font-mono-tabular">AD-XXXX</code> และ <code className="font-mono-tabular">MD-XXXX</code> ฝั่งเซิร์ฟเวอร์เท่านั้น</li>
              <li>ไฟล์ส่งออก CSV/PDF, Webhook Payload และไฟล์สำรอง JSON ไม่มีชื่อ-สกุล เลขบัตรประชาชน หรือเบอร์โทรศัพท์</li>
              <li>สามารถกดสแกนตรวจสอบในหน้า <strong>เชื่อมต่อ HOSxP &amp; PDPA</strong> เพื่อรับรองความปลอดภัยต่อคณะกรรมการ PDPA ของโรงพยาบาล</li>
            </ul>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">แนวทางสำรองและกู้คืนข้อมูล (Backup SOP)</div>
            <ul className="list-disc pl-4 space-y-1">
              <li>สร้างจุดสำรองทุกครั้งก่อนหรือหลังปรับเปลี่ยนจำนวนเตียงมาตรฐานและอัตรากำลังพยาบาลในหน้า <strong>ผู้ดูแลระบบและสำรองข้อมูล</strong></li>
              <li>ดาวน์โหลดไฟล์สำรอง <code className="font-mono-tabular">BKP-*.json</code> เก็บไว้ใน NAS/Server กลางของศูนย์คอมพิวเตอร์อย่างน้อยสัปดาห์ละ 1 ครั้ง</li>
              <li>ทุกไฟล์สำรองมีรหัส <code className="font-mono-tabular">SHA-256 Checksum</code> ป้องกันไฟล์เสียหายหรือถูกดัดแปลงก่อนกู้คืน</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
