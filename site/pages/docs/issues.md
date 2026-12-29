# Work on issues

Resolve an issue in a release, ignore it for a while, merge what belongs together, and take it to GitHub.

## Resolve

Press **Resolve** when the cause is fixed. Hematoma then opens the issue again when an error shows that the fix does not hold. Old copies of your app run on for a while after a release, so it looks at the release of each error:

| You choose | What opens it again |
|---|---|
| **Resolve** | An error from the newest release or a later one. If the newest release has had this error already, one from a release after it |
| **In** the newest release | An error from that release or a newer one |
| **In the next release** | An error from a release that is not known yet |
| **For every release** | The next error |

If you wait for the next release and none comes, an error after a week opens it too. An error without a release always does. On the command line:

```sh
hematoma resolve 3
hematoma resolve 3 --in next
hematoma resolve 3 --in shop@2.9.0
```

It answers what will happen: `Issue 3 is resolved. It opens again with an error from shop@2.9.0 or a newer release`.

## Releases

Hematoma learns of a release from

- the errors, when your SDK has a [`release`](/docs/sdks#release-and-environment),
- SDKs that send sessions, as soon as the new release starts,
- uploads of [source maps](/docs/source-maps) that name one,
- and your deploy, if you add a line to it:

```sh
hematoma release shop@2.9.0 --project shop
```

Use the same name as in the SDK. Once a deploy or an upload tells releases, only those count as the newest one, because anybody can send an error with a made-up release. Each issue shows under **Releases** which releases and environments had it.

If a deploy told a wrong name, an owner removes it in the dashboard: **Projects**, then **Releases**, then **Remove**.

## Ignore

An issue that nobody can fix now leaves the list, and nobody is told about it. Its errors are still counted. Choose a time, a number of errors, or neither:

```sh
hematoma ignore 3 --for 3d
hematoma ignore 3 --errors 1000
```

When that is over it is open again, and with the next error alerts and events say so. **Reopen** takes it back earlier. An agent can ignore for at most 7 days or 10,000 errors.

## Merge

Press **Select** above the list, tick the issues that have the same cause, and press **Merge**. The oldest one stays, with the errors and the history of all. New errors of any of them go there too. Under **History** you can split them off again.

## Assign and comment

An issue can belong to one person. Comments and everything that was done are under **History**, and in the text that an agent reads, so the next one who looks knows what is known.

```sh
hematoma assign 3 Kim
hematoma comment 3 "Old carts still have products that are gone"
```

## Filter

The list can show one project, environment, release or person, and issues that are open, resolved or ignored. The search looks for words, and [for a person](/docs/sdks#find-the-errors-of-a-person).

```sh
hematoma issues --project shop --environment production --assignee me
```

## GitHub

Give a project its repository under **Projects**. Then an issue has **Add a GitHub issue**, with the title and the text filled in. Read it before you send it, because a repository can be public.

- **Without a token,** GitHub opens in your browser. Paste the address of the new issue back into Hematoma to link it.
- **With a token,** one press makes and links it. Resolving here closes it there, and it opens there when it comes back here. You can turn that off.

For the token, make a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) for this one repository, with the permission **Issues: read and write**. Hematoma asks GitHub whether it works before it saves it. Only an owner can set it, and it is never shown again.

Any issue can also be linked to another address, such as a pull request. Agents can do that too. An issue on GitHub that an agent linked is closed there only once a person says so.
