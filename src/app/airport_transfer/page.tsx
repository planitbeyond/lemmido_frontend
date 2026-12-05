import RideForm from "../../components/ride-form/ride-form";

export const metadata = { title: "Airport Transfer · Lemmido" };

export default function AirportTransferPage() {
    return (
        <main>
            <RideForm kind="airport_transfer"/>
        </main>
    );
}
