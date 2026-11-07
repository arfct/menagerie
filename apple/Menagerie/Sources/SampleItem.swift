#if DEBUG
import Foundation
import MenagerieKit

// A place with links from four sources, for looking at the item view without
// an account: launch with MENAGERIE_OPEN_ITEM=sample (and
// MENAGERIE_ITEM_TAB=links), e.g. `xcrun simctl launch` with
// SIMCTL_CHILD_MENAGERIE_OPEN_ITEM=sample. The pictures are Wikimedia
// Commons photos; the place and its sites are made up.
enum SampleItem {
    static let id = "sample"

    static let loader = ItemLoader(
        entity: { _ in entity },
        anchors: { _ in AnchorsRead(anchors: anchors, syncing: false) }
    )

    static let entity = Entity(
        id: id, mediaType: "application/ld+json", subtype: "Place", title: "Hardy Coffee Co.",
        previewUrl: commons("f/fd/Caf%C3%A9_de_Flore.jpg"),
        body: #"{"@type":"Place","name":"Hardy Coffee Co.","address":"1031 Jones St, Omaha, NE 68102, USA","additionalType":"coffee_shop","telephone":"+1 402-934-7450","url":"https://hardycoffee.example/"}"#
    )

    static let anchors = [
        Anchor(url: "https://maps.google.com/?cid=1", kind: "google-maps", domain: "maps.google.com", siteName: "Google Maps",
               title: "Hardy Coffee Co.", description: "Coffee shop · 1031 Jones St",
               imageUrl: commons("f/fd/Caf%C3%A9_de_Flore.jpg"), imageWidth: 330, imageHeight: 248, rating: 4.7, ratingCount: 812),
        Anchor(url: "https://en.wikipedia.org/wiki/Hardy_Coffee", kind: "wikipedia", domain: "en.wikipedia.org", siteName: "Wikipedia",
               title: "Hardy Coffee", description: "Hardy Coffee is a coffee roaster and café in Omaha, Nebraska, in the Old Market.",
               imageUrl: commons("a/a5/Tazzina_di_caff%C3%A8_a_Ventimiglia.jpg"), imageWidth: 330, imageHeight: 272),
        Anchor(url: "https://hardycoffee.example/", kind: "web", domain: "hardycoffee.example", siteName: "Hardy Coffee",
               title: "Hardy Coffee Co.", description: "A small batch roaster and bakery.",
               imageUrl: commons("9/98/Latte_with_winged_tulip_art.jpg"), imageWidth: 330, imageHeight: 330),
        Anchor(url: "https://www.yelp.com/biz/hardy-coffee-omaha", kind: "yelp", domain: "yelp.com", siteName: "Yelp",
               title: "Hardy Coffee Co. - Omaha", description: "Specialties: espresso.", rating: 4.5, ratingCount: 120),
    ]

    private static func commons(_ path: String) -> String {
        let file = path.split(separator: "/").last!
        return "https://thumb.wikimedia.org/wikipedia/commons/thumb/\(path)/330px-\(file)"
    }
}
#endif
