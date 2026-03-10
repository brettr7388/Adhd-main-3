import { Spinner } from "@fluentui/react-components";

type Props = {
    message: string
};

export default function LoadingSpinner({ message } : Props) {
    return (
        <>
            <Spinner labelPosition="after" label={message} size="huge" />
        </>
    );
}