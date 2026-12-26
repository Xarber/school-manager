import { Redirect } from "expo-router";

// Keep previously saved creation links. The active editor now belongs
// to the same stack as the directory and the newly created class.
export default function CreateClassLink() {
    return <Redirect href="/profile/class/create" withAnchor />;
}
