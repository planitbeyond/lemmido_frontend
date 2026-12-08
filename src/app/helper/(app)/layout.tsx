import { PortalLayout } from "../../../components/staff/portal-pages";

// Every /helper page except /helper/login: helpers only, in the staff frame
export default function HelperLayout({ children }: { children: React.ReactNode }) {
    return <PortalLayout portal="helper">{children}</PortalLayout>;
}
