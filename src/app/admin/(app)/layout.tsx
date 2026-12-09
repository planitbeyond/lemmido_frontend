import { PortalLayout } from "../../../components/staff/portal-pages";

// Every /admin page except /admin/login: admins only, in the staff frame
export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return <PortalLayout portal="admin">{children}</PortalLayout>;
}
